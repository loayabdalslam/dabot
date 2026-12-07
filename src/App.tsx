import React, { useCallback, useEffect, useState } from "react";
import { ChatStage } from "./components/ChatStage";
import { CompanyModal } from "./components/CompanyModal";
import { ComputerDrawer } from "./components/ComputerDrawer";
import { CrmView } from "./components/CrmView";
import { MarketplaceView } from "./components/MarketplaceView";
import { ApprovalsView } from "./components/ApprovalsView";
import { AutomationsView } from "./components/AutomationsView";
import { MeetingsView } from "./components/MeetingsView";
import { StandupView } from "./components/StandupView";
import { DocumentsView } from "./components/DocumentsView";
import { BrainView } from "./components/BrainView";
import { EgoLiteView } from "./components/EgoLiteView";
import { OnboardingWizard } from "./components/OnboardingWizard";
import { VaultView } from "./components/VaultView";
import { SettingsView } from "./components/SettingsView";
import { TasksView } from "./components/TasksView";
import { NewBotModal } from "./components/NewBotModal";
import { NewGroupChatModal } from "./components/NewGroupChatModal";
import { Sidebar, type ActiveRoute } from "./components/Sidebar";
import { TitleBar } from "./components/TitleBar";
import { VoiceCallOverlay } from "./components/VoiceCallOverlay";
import { api, connectWebSocket } from "./lib/api";
import type {
  BootstrapData,
  Bot,
  Channel,
  Company,
  Message,
  MessageDeltaEvent,
  MessageStepEvent,
  RunStep,
  VoiceCallSession,
} from "./types/dabot";

export function App() {
  const [data, setData] = useState<BootstrapData | null>(null);
  const [activeRoute, setActiveRoute] = useState<ActiveRoute>({ kind: "tasks" });
  const [messages, setMessages] = useState<Message[]>([]);
  const [sending, setSending] = useState(false);
  const [computerOpen, setComputerOpen] = useState(false);
  const [botModal, setBotModal] = useState<{ open: boolean; bot: Bot | null; initialSkillIds?: string[] }>({
    open: false,
    bot: null,
  });
  const [companyModal, setCompanyModal] = useState<{ open: boolean; company: Company | null }>({
    open: false,
    company: null,
  });
  const [channelModal, setChannelModal] = useState<{ open: boolean; channel: Channel | null }>({
    open: false,
    channel: null,
  });
  const [activeCall, setActiveCall] = useState<VoiceCallSession | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const refreshBootstrap = useCallback(async (companyId?: string) => {
    const boot = await api.bootstrap(companyId);
    setData(boot);
    return boot;
  }, []);

  useEffect(() => {
    void refreshBootstrap().then((boot) => {
      if (boot.bots.length > 0) {
        setActiveRoute({ kind: "bot", id: boot.bots[0].id });
      } else {
        setActiveRoute({ kind: "tasks" });
      }
    });
  }, [refreshBootstrap]);

  useEffect(() => {
    if (activeRoute.kind === "bot" || activeRoute.kind === "channel") {
      void api.getMessages(activeRoute.kind, activeRoute.id).then(setMessages);
    }
  }, [activeRoute]);

  useEffect(() => {
    const ws = connectWebSocket((event, payload) => {
      if (event === "message.created") {
        const msg = payload as Message;
        setMessages((prev) => {
          if (
            activeRoute.kind === msg.targetType &&
            activeRoute.id === msg.targetId &&
            !prev.some((m) => m.id === msg.id)
          ) {
            return [...prev, msg];
          }
          return prev;
        });
        void refreshBootstrap();
      } else if (event === "message.delta") {
        // Live token stream for a bot reply (text + thinking), coalesced server-side every ~60ms.
        const d = payload as MessageDeltaEvent;
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== d.messageId) return m;
            const cardPayload = { ...(m.cardPayload || {}) };
            let content = m.content;
            if (d.replaceText !== undefined) content = d.replaceText;
            if (d.textDelta) content += d.textDelta;
            if (d.thinkingDelta) cardPayload.thinking = String(cardPayload.thinking || "") + d.thinkingDelta;
            return { ...m, content, cardPayload };
          })
        );
      } else if (event === "message.step") {
        const d = payload as MessageStepEvent;
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== d.messageId) return m;
            const cardPayload = { ...(m.cardPayload || {}) };
            const steps = Array.isArray(cardPayload.steps) ? [...(cardPayload.steps as RunStep[])] : [];
            const idx = steps.findIndex((s) => s.id === d.step.id);
            if (idx >= 0) steps[idx] = d.step;
            else steps.push(d.step);
            cardPayload.steps = steps;
            return { ...m, cardPayload };
          })
        );
      } else if (event === "message.deleted") {
        const d = payload as { id: string };
        setMessages((prev) => prev.filter((m) => m.id !== d.id));
      } else if (event === "message.updated") {
        const msg = payload as Message;
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev.map((m) => (m.id === msg.id ? msg : m));
          if (activeRoute.kind === msg.targetType && activeRoute.id === msg.targetId) return [...prev, msg];
          return prev;
        });
        void refreshBootstrap();
      } else if (event === "permission.requested") {
        const p = payload as { approval?: { botName?: string; title?: string } };
        showToast(`🔐 ${p.approval?.botName || "A bot"} needs your permission: ${p.approval?.title || "action"}`);
        void refreshBootstrap();
      } else if (event === "call.incoming" || event === "call.updated") {
        const call = payload as VoiceCallSession;
        if (call.status === "ended") {
          setActiveCall(null);
        } else {
          setActiveCall(call);
        }
        void refreshBootstrap();
      } else if (
        event === "bot.status" ||
        event === "bot.proactive" ||
        event === "approval.created" ||
        event === "approval.resolved" ||
        event === "routine.ran" ||
        event === "automation.ran" ||
        event === "task.updated" ||
        event === "crm.updated" ||
        event === "meeting.updated" ||
        event === "channel.created" ||
        event === "channel.updated" ||
        event === "company.created"
      ) {
        void refreshBootstrap();
      }
    });
    return () => ws.close();
  }, [activeRoute, refreshBootstrap]);

  useEffect(() => {
    if (!data) return;
    const root = document.documentElement;
    if (data.settings.theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    root.dir = data.settings.language === "ar" ? "rtl" : "ltr";
  }, [data?.settings.theme, data?.settings.language]);

  if (!data) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#F8F8F6] text-sm text-[#696968]">
        Starting Dabot Desktop & ASP Runtime…
      </div>
    );
  }

  const pendingApprovals = data.approvals.filter((a) => a.status === "pending");
  const installedClisCount = data.clis.filter((c) => c.installed).length;
  const activeCompany = data.companies.find((c) => c.id === data.activeCompanyId) || data.companies[0] || null;

  // Show clean zero-dummy Onboarding Wizard when no company exists yet
  if (!data.settings.onboardingCompleted || data.companies.length === 0) {
    return (
      <div className="flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        <TitleBar
          language={data.settings.language}
          theme={data.settings.theme}
          pendingApprovalsCount={0}
          installedClisCount={installedClisCount}
          onToggleLanguage={() =>
            void api
              .updateSettings({ language: data.settings.language === "en" ? "ar" : "en" })
              .then(() => refreshBootstrap())
          }
          onToggleTheme={() =>
            void api
              .updateSettings({ theme: data.settings.theme === "light" ? "dark" : "light" })
              .then(() => refreshBootstrap())
          }
          onOpenApprovals={() => {}}
          onOpenSettings={() => {}}
        />
        <OnboardingWizard
          language={data.settings.language}
          providers={data.providers}
          clis={data.clis}
          templates={data.templates}
          skills={data.skills || []}
          onToggleLanguage={() =>
            void api
              .updateSettings({ language: data.settings.language === "en" ? "ar" : "en" })
              .then(() => refreshBootstrap())
          }
          onComplete={async (payload) => {
            const res = await api.completeOnboarding(payload);
            const boot = await refreshBootstrap(res.company.id);
            if (res.channel) {
              setActiveRoute({ kind: "channel", id: res.channel.id });
            } else if (boot.channels[0]) {
              setActiveRoute({ kind: "channel", id: boot.channels[0].id });
            } else if (boot.bots[0]) {
              setActiveRoute({ kind: "bot", id: boot.bots[0].id });
            } else {
              setActiveRoute({ kind: "tasks" });
            }
          }}
        />
      </div>
    );
  }

  const activeBot =
    activeRoute.kind === "bot"
      ? data.bots.find((b) => b.id === activeRoute.id) || data.bots[0] || null
      : null;

  const activeChannel =
    activeRoute.kind === "channel"
      ? data.channels.find((c) => c.id === activeRoute.id) || null
      : null;

  const handleSendMessage = async (text: string) => {
    if (activeRoute.kind !== "bot" && activeRoute.kind !== "channel") return;
    setSending(true);
    try {
      const res = await api.sendMessage(activeRoute.kind, activeRoute.id, { content: text });
      setMessages((prev) => {
        const next = [...prev];
        for (const item of [res.userMessage, ...res.replies]) {
          const idx = next.findIndex((m) => m.id === item.id);
          // The streamed placeholder already exists: swap in the final persisted version.
          if (idx >= 0) next[idx] = item;
          else next.push(item);
        }
        return next;
      });
      await refreshBootstrap();
    } finally {
      setSending(false);
    }
  };

  const handleExportTemplate = async (botId: string) => {
    const recipe = await api.exportTemplate(botId);
    await navigator.clipboard?.writeText(JSON.stringify(recipe, null, 2)).catch(() => {});
    showToast("Template recipe copied to clipboard (secrets stripped).");
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <TitleBar
        language={data.settings.language}
        theme={data.settings.theme}
        pendingApprovalsCount={pendingApprovals.length}
        installedClisCount={installedClisCount}
        onToggleLanguage={() =>
          void api
            .updateSettings({ language: data.settings.language === "en" ? "ar" : "en" })
            .then(() => refreshBootstrap())
        }
        onToggleTheme={() =>
          void api
            .updateSettings({ theme: data.settings.theme === "light" ? "dark" : "light" })
            .then(() => refreshBootstrap())
        }
        onOpenApprovals={() => setActiveRoute({ kind: "approvals" })}
        onOpenSettings={() => setActiveRoute({ kind: "settings" })}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <Sidebar
          language={data.settings.language}
          companies={data.companies}
          activeCompany={activeCompany}
          bots={data.bots}
          channels={data.channels}
          lastMessages={data.lastMessages}
          activeRoute={activeRoute}
          pendingApprovalsCount={pendingApprovals.length}
          tasksCount={data.tasks.filter((t) => t.status !== "done").length}
          dealsCount={data.crmDeals.filter((d) => d.stage !== "won" && d.stage !== "lost").length}
          automationsCount={data.automations.filter((a) => a.enabled).length}
          onSelectCompany={async (companyId) => {
            await api.selectCompany(companyId);
            const boot = await refreshBootstrap(companyId);
            setComputerOpen(false);
            if (boot.bots[0]) setActiveRoute({ kind: "bot", id: boot.bots[0].id });
            else setActiveRoute({ kind: "tasks" });
          }}
          onOpenNewCompany={() => setCompanyModal({ open: true, company: null })}
          onEditCompany={(c) => setCompanyModal({ open: true, company: c })}
          onSelectRoute={(route) => {
            setActiveRoute(route);
            if (route.kind === "bot") {
              void api.markBotRead(route.id).then(() => refreshBootstrap());
            }
          }}
          onOpenNewBot={() => setBotModal({ open: true, bot: null })}
          onCreateChannel={() => setChannelModal({ open: true, channel: null })}
        />

        {(activeRoute.kind === "bot" || activeRoute.kind === "channel") && (
          <>
            {activeBot || activeChannel ? (
              <>
                <ChatStage
                  language={data.settings.language}
                  targetType={activeRoute.kind}
                  bot={activeBot}
                  channel={activeChannel}
                  allBots={data.bots}
                  messages={messages}
                  providers={data.providers}
                  clis={data.clis}
                  sending={sending}
                  computerOpen={computerOpen && Boolean(activeBot)}
                  onToggleComputer={() => setComputerOpen((o) => !o)}
                  onSendMessage={handleSendMessage}
                  onResolveApproval={async (id, decision) => {
                    await api.resolveApproval(id, decision);
                    await refreshBootstrap();
                    if (activeRoute.kind === "bot" || activeRoute.kind === "channel") {
                      setMessages(await api.getMessages(activeRoute.kind, activeRoute.id));
                    }
                  }}
                  onResolveMemory={async (memId, status, messageId, cardPayload) => {
                    await api.updateMemory(memId, status, messageId, cardPayload);
                    setMessages(await api.getMessages(activeRoute.kind, activeRoute.id));
                    await refreshBootstrap();
                  }}
                  onExportTemplate={handleExportTemplate}
                  onEditBot={(b) => setBotModal({ open: true, bot: b })}
                  onUpdateBotBinding={async (botId, patch) => {
                    await api.updateBot(botId, patch);
                    await refreshBootstrap();
                  }}
                  onTriggerProactive={async (botId) => {
                    await api.triggerProactive(botId);
                    await refreshBootstrap();
                    setMessages(await api.getMessages("bot", botId));
                  }}
                  onCallBot={async (botId) => {
                    const call = await api.startVoiceCall(botId, {
                      reason: "Live Voice Call",
                      initiatedBy: "bot",
                    });
                    setActiveCall(call);
                  }}
                  onEditChannel={(ch) => setChannelModal({ open: true, channel: ch })}
                  onStartRoundtable={async (channelId, topic) => {
                    setSending(true);
                    try {
                      await api.discussChannel(channelId, { topic, rounds: 1 });
                      setMessages(await api.getMessages("channel", channelId));
                      await refreshBootstrap();
                    } finally {
                      setSending(false);
                    }
                  }}
                />
                {computerOpen && activeBot && (
                  <ComputerDrawer
                    language={data.settings.language}
                    bot={activeBot}
                    onClose={() => setComputerOpen(false)}
                    onUpdateBot={async (id, patch) => {
                      await api.updateBot(id, patch);
                      await refreshBootstrap();
                    }}
                  />
                )}
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                <h2 className="text-lg font-semibold">No Bots in {activeCompany?.name} yet</h2>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Create a Bot or add one from Marketplace templates to start chatting.
                </p>
                <div className="mt-4 flex gap-2">
                  <button
                    onClick={() => setBotModal({ open: true, bot: null })}
                    className="rounded-full bg-[var(--text-primary)] px-4 py-1.5 text-xs font-medium text-[var(--bg-surface)]"
                  >
                    + Create Bot
                  </button>
                  <button
                    onClick={() => setActiveRoute({ kind: "marketplace" })}
                    className="rounded-full border border-[var(--border-hairline)] px-4 py-1.5 text-xs font-medium"
                  >
                    Browse Templates
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {activeRoute.kind === "tasks" && (
          <TasksView
            company={activeCompany}
            userName={data.settings.userName || "Me"}
            tasks={data.tasks}
            bots={data.bots}
            deals={data.crmDeals}
            onCreateTask={async (body) => {
              await api.createTask(body);
              await refreshBootstrap();
            }}
            onUpdateTask={async (id, patch) => {
              await api.updateTask(id, patch);
              await refreshBootstrap();
            }}
            onDeleteTask={async (id) => {
              await api.deleteTask(id);
              await refreshBootstrap();
            }}
            onRunBotOnTask={async (id, botId) => {
              await api.runBotOnTask(id, botId);
              await refreshBootstrap();
              showToast("Bot completed task run — moved to Review.");
            }}
          />
        )}

        {activeRoute.kind === "automations" && (
          <AutomationsView
            company={activeCompany}
            automations={data.automations}
            bots={data.bots}
            onCreate={async (body) => {
              await api.createAutomation(body);
              await refreshBootstrap();
            }}
            onUpdate={async (id, patch) => {
              await api.updateAutomation(id, patch);
              await refreshBootstrap();
            }}
            onRun={async (id) => {
              await api.runAutomation(id);
              await refreshBootstrap();
              showToast("Automation executed.");
            }}
            onDelete={async (id) => {
              await api.deleteAutomation(id);
              await refreshBootstrap();
            }}
          />
        )}

        {activeRoute.kind === "crm" && (
          <CrmView
            company={activeCompany}
            contacts={data.crmContacts}
            deals={data.crmDeals}
            activities={data.crmActivities}
            bots={data.bots}
            onCreateContact={async (body) => {
              await api.createContact(body);
              await refreshBootstrap();
            }}
            onUpdateContact={async (id, patch) => {
              await api.updateContact(id, patch);
              await refreshBootstrap();
            }}
            onDeleteContact={async (id) => {
              await api.deleteContact(id);
              await refreshBootstrap();
            }}
            onCreateDeal={async (body) => {
              await api.createDeal(body);
              await refreshBootstrap();
            }}
            onUpdateDeal={async (id, patch) => {
              await api.updateDeal(id, patch);
              await refreshBootstrap();
            }}
            onDeleteDeal={async (id) => {
              await api.deleteDeal(id);
              await refreshBootstrap();
            }}
            onAskBotOnDeal={async (dealId, botId) => {
              await api.askBotOnDeal(dealId, { botId });
              await refreshBootstrap();
              showToast("Bot drafted CRM deal update.");
            }}
          />
        )}

        {activeRoute.kind === "marketplace" && (
          <MarketplaceView
            language={data.settings.language}
            templates={data.templates}
            plugins={data.plugins}
            ceoToolkits={data.ceoToolkits}
            composioStatus={data.composioStatus}
            onInstallTemplate={async (tplId) => {
              const bot = await api.installTemplate(tplId, activeCompany?.id);
              await refreshBootstrap();
              setActiveRoute({ kind: "bot", id: bot.id });
              showToast(`Added ${bot.name} to ${activeCompany?.name}!`);
            }}
            onCreateMultiSkillBot={(skillIds) =>
              setBotModal({ open: true, bot: null, initialSkillIds: skillIds })
            }
            onTogglePlugin={async (id) => {
              await api.togglePlugin(id);
              await refreshBootstrap();
            }}
            onAddCustomPlugin={async (body) => {
              await api.addCustomPlugin(body);
              await refreshBootstrap();
            }}
            onRefresh={async () => {
              await refreshBootstrap();
            }}
          />
        )}

        {activeRoute.kind === "approvals" && (
          <ApprovalsView
            language={data.settings.language}
            approvals={data.approvals}
            auditLogs={data.auditLogs}
            onResolve={async (id, decision) => {
              await api.resolveApproval(id, decision);
              await refreshBootstrap();
            }}
          />
        )}

        {activeRoute.kind === "standup" && (
          <StandupView
            language={data.settings.language}
            meetings={data.meetings}
            bots={data.bots}
            userName={data.settings.userName}
            onRefresh={async () => {
              await refreshBootstrap();
            }}
            onCallBot={async (botId) => {
              const call = await api.startVoiceCall(botId, { reason: "Direct voice conversation", initiatedBy: "user" });
              setActiveCall(call);
            }}
          />
        )}

        {activeRoute.kind === "documents" && <DocumentsView language={data.settings.language} />}
        {activeRoute.kind === "brain" && <BrainView language={data.settings.language} />}

        {activeRoute.kind === "meetings" && (
          <MeetingsView
            language={data.settings.language}
            meetings={data.meetings}
            bots={data.bots}
            onCreateMeeting={async (body) => {
              await api.createMeeting(body);
              await refreshBootstrap();
            }}
            onSendUtterance={async (id, text) => {
              await api.addMeetingUtterance(id, { speaker: data.settings.userName || "You", text });
              await refreshBootstrap();
            }}
            onEndMeeting={async (id) => {
              await api.endMeeting(id);
              await refreshBootstrap();
            }}
            onCallBot={async (botId, reason) => {
              const call = await api.startVoiceCall(botId, { reason, initiatedBy: "bot" });
              setActiveCall(call);
            }}
            onRefresh={async () => {
              await refreshBootstrap();
            }}
          />
        )}

        {activeRoute.kind === "ego" && (
          <EgoLiteView language={data.settings.language} bots={data.bots} />
        )}

        {activeRoute.kind === "vault" && (
          <VaultView
            entries={data.vaultEntries}
            bots={data.bots}
            onSaveEntry={async (body) => {
              await api.upsertVault(body);
              await refreshBootstrap();
              showToast("Encrypted and stored in local Vault.");
            }}
            onDeleteEntry={async (id) => {
              await api.deleteVault(id);
              await refreshBootstrap();
            }}
          />
        )}

        {activeRoute.kind === "settings" && (
          <SettingsView
            settings={data.settings}
            providers={data.providers}
            clis={data.clis}
            ides={data.ides || []}
            aspEndpoints={data.aspEndpoints}
            onRefresh={async () => {
              await refreshBootstrap();
            }}
            onUpdateSettings={async (patch) => {
              await api.updateSettings(patch);
              await refreshBootstrap();
              showToast("Settings saved.");
            }}
          />
        )}
      </div>

      {botModal.open && (
        <NewBotModal
          initialBot={botModal.bot}
          initialSkillIds={botModal.initialSkillIds}
          skills={data.skills || []}
          providers={data.providers}
          clis={data.clis}
          onClose={() => setBotModal({ open: false, bot: null })}
          onSave={async (payload, existingId) => {
            if (existingId) {
              await api.updateBot(existingId, payload);
            } else {
              const created = await api.createBot({ ...payload, companyId: activeCompany?.id });
              setActiveRoute({ kind: "bot", id: created.id });
            }
            await refreshBootstrap();
          }}
          onDelete={async (id) => {
            await api.deleteBot(id);
            const boot = await refreshBootstrap();
            if (boot.bots[0]) setActiveRoute({ kind: "bot", id: boot.bots[0].id });
            else setActiveRoute({ kind: "tasks" });
          }}
        />
      )}

      {companyModal.open && (
        <CompanyModal
          initialCompany={companyModal.company}
          canDelete={data.companies.length > 1}
          onClose={() => setCompanyModal({ open: false, company: null })}
          onSave={async (body, existingId) => {
            if (existingId) {
              await api.updateCompany(existingId, body);
              await refreshBootstrap();
            } else {
              const created = await api.createCompany(body);
              await refreshBootstrap(created.id);
              setActiveRoute({ kind: "tasks" });
              showToast(`Switched to ${created.name}`);
            }
          }}
          onDelete={async (id) => {
            const res = await api.deleteCompany(id);
            await refreshBootstrap(res.remaining[0]?.id);
            setActiveRoute({ kind: "tasks" });
          }}
        />
      )}

      {channelModal.open && (
        <NewGroupChatModal
          language={data.settings.language}
          initialChannel={channelModal.channel}
          bots={data.bots}
          onClose={() => setChannelModal({ open: false, channel: null })}
          onSave={async (body, existingId) => {
            if (existingId) {
              await api.updateChannel(existingId, body);
              await refreshBootstrap();
            } else {
              const ch = await api.createChannel({
                name: body.name,
                topic: body.topic,
                botIds: body.botIds,
              });
              await refreshBootstrap();
              setActiveRoute({ kind: "channel", id: ch.id });
              if (body.initialRoundtableTopic) {
                void api.discussChannel(ch.id, { topic: body.initialRoundtableTopic, rounds: 1 }).then(async () => {
                  setMessages(await api.getMessages("channel", ch.id));
                  await refreshBootstrap();
                });
              }
            }
          }}
        />
      )}

      {activeCall && (
        <VoiceCallOverlay
          call={activeCall}
          language={data.settings.language}
          onUpdateCall={setActiveCall}
          onClose={() => setActiveCall(null)}
        />
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-full bg-[var(--text-primary)] px-4 py-2 text-xs font-medium text-[var(--bg-surface)] shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
