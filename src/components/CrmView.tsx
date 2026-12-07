import React, { useMemo, useState } from "react";
import {
  Briefcase,
  DollarSign,
  History,
  Plus,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import type {
  Bot,
  Company,
  CrmActivity,
  CrmContact,
  CrmDeal,
  DealStage,
} from "../types/dabot";
import { BotMark } from "./BotMark";

interface CrmViewProps {
  company: Company | null;
  contacts: CrmContact[];
  deals: CrmDeal[];
  activities: CrmActivity[];
  bots: Bot[];
  onCreateContact: (body: Partial<CrmContact>) => Promise<void>;
  onUpdateContact: (id: string, patch: Partial<CrmContact>) => Promise<void>;
  onDeleteContact: (id: string) => Promise<void>;
  onCreateDeal: (body: Partial<CrmDeal>) => Promise<void>;
  onUpdateDeal: (id: string, patch: Partial<CrmDeal>) => Promise<void>;
  onDeleteDeal: (id: string) => Promise<void>;
  onAskBotOnDeal: (dealId: string, botId?: string) => Promise<void>;
}

const STAGES: Array<{ id: DealStage; label: string }> = [
  { id: "lead", label: "Lead" },
  { id: "qualified", label: "Qualified" },
  { id: "proposal", label: "Proposal" },
  { id: "negotiation", label: "Negotiation" },
  { id: "won", label: "Won" },
  { id: "lost", label: "Lost" },
];

export const CrmView: React.FC<CrmViewProps> = ({
  company,
  contacts,
  deals,
  activities,
  bots,
  onCreateContact,
  onUpdateContact,
  onDeleteContact,
  onCreateDeal,
  onUpdateDeal,
  onDeleteDeal,
  onAskBotOnDeal,
}) => {
  const [tab, setTab] = useState<"deals" | "contacts" | "activity">("deals");
  const [showAddContact, setShowAddContact] = useState(false);
  const [showAddDeal, setShowAddDeal] = useState(false);
  const [busyDealId, setBusyDealId] = useState<string | null>(null);

  // Contact form
  const [cName, setCName] = useState("");
  const [cEmail, setCEmail] = useState("");
  const [cPhone, setCPhone] = useState("");
  const [cRole, setCRole] = useState("");
  const [cAccount, setCAccount] = useState("");

  // Deal form
  const [dTitle, setDTitle] = useState("");
  const [dAccount, setDAccount] = useState("");
  const [dValue, setDValue] = useState("5000");
  const [dContactId, setDContactId] = useState("");
  const [dOwnerBotId, setDOwnerBotId] = useState(bots[0]?.id || "");

  const botMap = useMemo(() => new Map(bots.map((b) => [b.id, b])), [bots]);
  const contactMap = useMemo(() => new Map(contacts.map((c) => [c.id, c])), [contacts]);

  const openPipelineUsd = useMemo(
    () =>
      deals
        .filter((d) => d.stage !== "won" && d.stage !== "lost")
        .reduce((acc, d) => acc + (d.valueUsd || 0), 0),
    [deals]
  );

  const wonUsd = useMemo(
    () => deals.filter((d) => d.stage === "won").reduce((acc, d) => acc + (d.valueUsd || 0), 0),
    [deals]
  );

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)]">
      {/* Header + Stats */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-4 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-4">
        <div>
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            {company?.name || "Company"} · Small CRM
          </div>
          <h1 className="text-xl font-semibold tracking-tight">Pipeline, Contacts & Bot Outreach</h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-4 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-1.5 text-xs">
            <span className="flex items-center gap-1">
              <DollarSign className="h-3.5 w-3.5 text-emerald-600" />
              <strong>${openPipelineUsd.toLocaleString()}</strong> Open
            </span>
            <span className="text-[var(--text-secondary)]">|</span>
            <span>
              <strong>${wonUsd.toLocaleString()}</strong> Won
            </span>
            <span className="text-[var(--text-secondary)]">|</span>
            <span>
              <strong>{contacts.length}</strong> Contacts
            </span>
          </div>

          <div className="flex rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5 text-xs">
            <button
              onClick={() => setTab("deals")}
              className={`flex items-center gap-1 rounded-full px-3 py-1 font-medium ${
                tab === "deals" ? "bg-[var(--text-primary)] text-[var(--bg-surface)]" : "text-[var(--text-secondary)]"
              }`}
            >
              <Briefcase className="h-3.5 w-3.5" />
              Deals ({deals.length})
            </button>
            <button
              onClick={() => setTab("contacts")}
              className={`flex items-center gap-1 rounded-full px-3 py-1 font-medium ${
                tab === "contacts" ? "bg-[var(--text-primary)] text-[var(--bg-surface)]" : "text-[var(--text-secondary)]"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Contacts ({contacts.length})
            </button>
            <button
              onClick={() => setTab("activity")}
              className={`flex items-center gap-1 rounded-full px-3 py-1 font-medium ${
                tab === "activity" ? "bg-[var(--text-primary)] text-[var(--bg-surface)]" : "text-[var(--text-secondary)]"
              }`}
            >
              <History className="h-3.5 w-3.5" />
              Activity
            </button>
          </div>

          <button
            onClick={() => {
              if (tab === "contacts") setShowAddContact((s) => !s);
              else setShowAddDeal((s) => !s);
            }}
            className="flex items-center gap-1 rounded-full bg-[var(--text-primary)] px-4 py-1.5 text-xs font-medium text-[var(--bg-surface)]"
          >
            <Plus className="h-3.5 w-3.5" />
            {tab === "contacts" ? "Add Contact" : "New Deal"}
          </button>
        </div>
      </div>

      {/* Add Deal Form */}
      {showAddDeal && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!dTitle.trim()) return;
            await onCreateDeal({
              title: dTitle.trim(),
              accountName: dAccount.trim(),
              valueUsd: Number(dValue || 0),
              contactId: dContactId || null,
              ownerBotId: dOwnerBotId || null,
              stage: "lead",
            });
            setDTitle("");
            setDAccount("");
            setShowAddDeal(false);
          }}
          className="flex flex-wrap items-center gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-3 text-xs"
        >
          <input
            required
            value={dTitle}
            onChange={(e) => setDTitle(e.target.value)}
            placeholder="Deal title..."
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 outline-none"
          />
          <input
            value={dAccount}
            onChange={(e) => setDAccount(e.target.value)}
            placeholder="Account / Company"
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 outline-none"
          />
          <input
            type="number"
            value={dValue}
            onChange={(e) => setDValue(e.target.value)}
            placeholder="Value ($)"
            className="w-28 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 outline-none"
          />
          <select
            value={dContactId}
            onChange={(e) => setDContactId(e.target.value)}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 outline-none"
          >
            <option value="">Link Contact (optional)</option>
            {contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={dOwnerBotId}
            onChange={(e) => setDOwnerBotId(e.target.value)}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 outline-none"
          >
            <option value="">Owner Bot (optional)</option>
            {bots.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="rounded-full bg-[var(--text-primary)] px-4 py-1.5 font-medium text-[var(--bg-surface)]"
          >
            Save Deal
          </button>
        </form>
      )}

      {/* Add Contact Form */}
      {showAddContact && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!cName.trim()) return;
            await onCreateContact({
              name: cName.trim(),
              email: cEmail.trim(),
              phone: cPhone.trim(),
              role: cRole.trim(),
              accountName: cAccount.trim(),
              status: "prospect",
            });
            setCName("");
            setCEmail("");
            setCPhone("");
            setCRole("");
            setCAccount("");
            setShowAddContact(false);
          }}
          className="flex flex-wrap items-center gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-3 text-xs"
        >
          <input
            required
            value={cName}
            onChange={(e) => setCName(e.target.value)}
            placeholder="Contact name *"
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 outline-none"
          />
          <input
            value={cEmail}
            onChange={(e) => setCEmail(e.target.value)}
            placeholder="Email"
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 outline-none"
          />
          <input
            value={cPhone}
            onChange={(e) => setCPhone(e.target.value)}
            placeholder="Phone"
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 outline-none"
          />
          <input
            value={cRole}
            onChange={(e) => setCRole(e.target.value)}
            placeholder="Role / Title"
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 outline-none"
          />
          <input
            value={cAccount}
            onChange={(e) => setCAccount(e.target.value)}
            placeholder="Company / Account"
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 outline-none"
          />
          <button
            type="submit"
            className="rounded-full bg-[var(--text-primary)] px-4 py-1.5 font-medium text-[var(--bg-surface)]"
          >
            Save Contact
          </button>
        </form>
      )}

      {/* Body */}
      <div className="flex-1 overflow-auto p-6">
        {tab === "deals" && (
          <>
            {deals.length === 0 ? (
              <div className="mx-auto mt-12 max-w-md rounded-3xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center">
                <Briefcase className="mx-auto h-8 w-8 text-[var(--text-secondary)]" />
                <h3 className="mt-3 text-base font-semibold">No deals in {company?.name}'s CRM yet</h3>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Add your real leads and deals here, and ask any Bot to research accounts or draft outreach.
                </p>
                <button
                  onClick={() => setShowAddDeal(true)}
                  className="mt-4 rounded-full bg-[var(--text-primary)] px-4 py-1.5 text-xs font-medium text-[var(--bg-surface)]"
                >
                  + Create First Deal
                </button>
              </div>
            ) : (
              <div className="grid min-w-[1080px] grid-cols-6 gap-3">
                {STAGES.map((st) => {
                  const stageDeals = deals.filter((d) => d.stage === st.id);
                  const sum = stageDeals.reduce((a, d) => a + (d.valueUsd || 0), 0);
                  return (
                    <div
                      key={st.id}
                      className="flex flex-col rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3"
                    >
                      <div className="mb-2.5 flex items-center justify-between px-1">
                        <span className="text-xs font-semibold">{st.label}</span>
                        <span className="text-[10.5px] text-[var(--text-secondary)]">
                          ${sum.toLocaleString()}
                        </span>
                      </div>
                      <div className="space-y-2">
                        {stageDeals.map((deal) => {
                          const bot = deal.ownerBotId ? botMap.get(deal.ownerBotId) : null;
                          const contact = deal.contactId ? contactMap.get(deal.contactId) : null;
                          return (
                            <div
                              key={deal.id}
                              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs"
                            >
                              <div className="flex items-start justify-between gap-1">
                                <span className="font-semibold leading-snug">{deal.title}</span>
                                <button
                                  onClick={() => void onDeleteDeal(deal.id)}
                                  className="text-[var(--text-secondary)] hover:text-red-600"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                              <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
                                {deal.accountName || "No account"} ·{" "}
                                <strong className="text-[var(--text-primary)]">
                                  ${deal.valueUsd.toLocaleString()}
                                </strong>
                              </div>
                              {contact && (
                                <div className="mt-0.5 truncate text-[10.5px] text-[var(--text-secondary)]">
                                  {contact.name}
                                </div>
                              )}

                              <div className="mt-2.5 flex items-center justify-between border-t border-[var(--border-hairline)] pt-2">
                                {bot ? (
                                  <div className="flex items-center gap-1 truncate">
                                    <BotMark shape={bot.shape} color={bot.color} size={16} />
                                    <span className="truncate text-[10.5px]">{bot.name}</span>
                                  </div>
                                ) : (
                                  <span className="text-[10px] text-[var(--text-secondary)]">No bot</span>
                                )}
                                {bots.length > 0 && (
                                  <button
                                    disabled={busyDealId === deal.id}
                                    onClick={async () => {
                                      setBusyDealId(deal.id);
                                      try {
                                        await onAskBotOnDeal(deal.id, bot?.id || bots[0].id);
                                      } finally {
                                        setBusyDealId(null);
                                      }
                                    }}
                                    className="flex items-center gap-1 rounded-full bg-[var(--text-primary)] px-2 py-0.5 text-[10px] font-medium text-[var(--bg-surface)]"
                                  >
                                    <Sparkles className="h-2.5 w-2.5" />
                                    {busyDealId === deal.id ? "..." : "Ask Bot"}
                                  </button>
                                )}
                              </div>

                              <select
                                value={deal.stage}
                                onChange={(e) => void onUpdateDeal(deal.id, { stage: e.target.value as DealStage })}
                                className="mt-2 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 text-[10.5px] outline-none"
                              >
                                {STAGES.map((s) => (
                                  <option key={s.id} value={s.id}>
                                    Stage: {s.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {tab === "contacts" && (
          <div className="overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            {contacts.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--text-secondary)]">
                No contacts yet. Click <strong>+ Add Contact</strong> above to add your real contacts.
              </div>
            ) : (
              contacts.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-4 py-3 text-xs last:border-b-0"
                >
                  <div>
                    <div className="font-semibold">
                      {c.name} {c.role ? <span className="font-normal text-[var(--text-secondary)]">· {c.role}</span> : null}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      {c.accountName || "Independent"} {c.email ? `· ${c.email}` : ""} {c.phone ? `· ${c.phone}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={c.status}
                      onChange={(e) =>
                        void onUpdateContact(c.id, { status: e.target.value as CrmContact["status"] })
                      }
                      className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px]"
                    >
                      <option value="prospect">Prospect</option>
                      <option value="active">Active</option>
                      <option value="customer">Customer</option>
                      <option value="churned">Churned</option>
                    </select>
                    <button
                      onClick={() => void onDeleteContact(c.id)}
                      className="text-[var(--text-secondary)] hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === "activity" && (
          <div className="overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            {activities.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--text-secondary)]">
                No CRM activity yet.
              </div>
            ) : (
              activities.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-2.5 text-xs last:border-b-0"
                >
                  <div>
                    <span className="font-semibold">{a.actor}</span>:{" "}
                    <span className="text-[var(--text-secondary)]">{a.summary}</span>
                  </div>
                  <span className="text-[10.5px] text-[var(--text-secondary)]">
                    {new Date(a.createdAt).toLocaleString()}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};
