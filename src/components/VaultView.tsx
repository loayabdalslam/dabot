import React, { useState } from "react";
import { KeyRound, Lock, Plus, ShieldCheck, Trash2 } from "lucide-react";
import type { Bot, VaultEntry } from "../types/dabot";

interface VaultViewProps {
  entries: VaultEntry[];
  bots: Bot[];
  onSaveEntry: (body: {
    service: string;
    label: string;
    username: string;
    secret: string;
    allowedBotIds: string[];
  }) => Promise<void>;
  onDeleteEntry: (id: string) => Promise<void>;
}

export const VaultView: React.FC<VaultViewProps> = ({
  entries,
  bots,
  onSaveEntry,
  onDeleteEntry,
}) => {
  const [service, setService] = useState("");
  const [label, setLabel] = useState("");
  const [username, setUsername] = useState("");
  const [secret, setSecret] = useState("");
  const [selectedBots, setSelectedBots] = useState<string[]>([]);

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--bg-canvas)] p-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <div className="text-xs font-medium text-[var(--text-secondary)]">Security · Encrypted AES-256-GCM</div>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Credentials stay with you.</h1>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
            Passwords, API tokens, 2FA codes, and payment details stay encrypted in your local Vault. Bots work inside the sessions you sign in to — passwords are never shared in chat.
          </p>
        </div>

        {/* Add Secure Credential / Session */}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!service.trim() || !secret.trim()) return;
            await onSaveEntry({
              service: service.trim(),
              label: label.trim() || service.trim(),
              username: username.trim(),
              secret: secret.trim(),
              allowedBotIds: selectedBots,
            });
            setService("");
            setLabel("");
            setUsername("");
            setSecret("");
            setSelectedBots([]);
          }}
          className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5"
        >
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Lock className="h-4 w-4 text-emerald-600" />
            <span>Secure Form · Add Credential or App Session</span>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <input
              value={service}
              onChange={(e) => setService(e.target.value)}
              placeholder="Service (e.g. Zendesk, Linear, Stripe)"
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs outline-none"
            />
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Workspace / Label (e.g. acme.zendesk.com)"
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs outline-none"
            />
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Work email or username"
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs outline-none"
            />
            <input
              type="password"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder="Password, API key, or session token (masked)"
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs outline-none"
            />
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">Allowed Bots:</span>
            {bots.map((b) => {
              const active = selectedBots.includes(b.id);
              return (
                <button
                  type="button"
                  key={b.id}
                  onClick={() =>
                    setSelectedBots((prev) =>
                      active ? prev.filter((x) => x !== b.id) : [...prev, b.id]
                    )
                  }
                  className={`rounded-full px-2.5 py-0.5 text-[11px] transition ${
                    active
                      ? "bg-[var(--text-primary)] text-[var(--bg-surface)]"
                      : "border border-[var(--border-hairline)] text-[var(--text-secondary)]"
                  }`}
                >
                  {b.name}
                </button>
              );
            })}
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              className="flex items-center gap-1.5 rounded-full bg-[var(--text-primary)] px-4 py-1.5 text-xs font-medium text-[var(--bg-surface)]"
            >
              <Plus className="h-3.5 w-3.5" />
              Encrypt & Store in Vault
            </button>
          </div>
        </form>

        {/* Signed in · Your sessions */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <span>Signed in · Your sessions</span>
          </div>

          {entries.map((entry) => (
            <div
              key={entry.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3 text-xs"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--bg-subtle)]">
                  <KeyRound className="h-4 w-4 text-[var(--text-primary)]" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{entry.service}</span>
                    <span className="text-[11px] text-[var(--text-secondary)]">{entry.label}</span>
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                    {entry.username || "session"} · password never shared ({entry.secretMasked})
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                  Session · {entry.sessionStatus}
                </span>
                <button
                  onClick={() => void onDeleteEntry(entry.id)}
                  className="rounded-full p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
