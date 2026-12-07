import React from "react";
import { ApprovalsView } from "../components/ApprovalsView";
import { AutomationsView } from "../components/AutomationsView";
import { BrainView } from "../components/BrainView";
import { ChatStage } from "../components/ChatStage";
import { ComputerDrawer } from "../components/ComputerDrawer";
import { CrmView } from "../components/CrmView";
import { DocumentsView } from "../components/DocumentsView";
import { EgoLiteView } from "../components/EgoLiteView";
import { MarketplaceView } from "../components/MarketplaceView";
import { MeetingsView } from "../components/MeetingsView";
import { SettingsView } from "../components/SettingsView";
import type { ActiveRoute } from "../components/Sidebar";
import { StandupView } from "../components/StandupView";
import { TasksView } from "../components/TasksView";
import { VaultView } from "../components/VaultView";
import { api } from "../lib/api";
import { useApp } from "../state/AppContext";

/**
 * Declarative View Registry mapping each ActiveRoute kind to its feature view.
 * To add a new view/module, add its route union and register a renderer here.
 */
export const MainViewOutlet: React.FC = () => {
  const {
    data,
    activeCompany,
    activeRoute,
    setActiveRoute,
    messages,
    setMessages,
    sending,
    setSending,
    computerOpen,
    setComputerOpen,
    setBotModal,
    setChannelModal,
    setActiveCall,
    showToast,
    refreshBootstrap,
    handleSendMessage,
    handleExportTemplate,
  } = useApp();

  if (!data) return null;

  const activeBot =
    activeRoute.kind === "bot"
      ? data.bots.find((b) => b.id === activeRoute.id) || data.bots[0] || null
      : null;

  const activeChannel =
    activeRoute.kind === "channel"
      ? data.channels.find((c) => c.id === activeRoute.id) || null
      : null;

  const renderChatStage = () => {
    if (!activeBot && !activeChannel) {
      return (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-8 py-7 shadow-xs">
            <h2 className="text-lg font-semibold">No Bots in {activeCompany?.name} yet</h2>
            <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
              Create a Bot or add one from Marketplace templates to start chatting.
            </p>
            <div className="mt-5 flex justify-center gap-2">
              <button
                onClick={() => setBotModal({ open: true, bot: null })}
                className="rounded-full bg-[var(--text-primary)] px-4 py-1.5 text-xs font-medium text-[var(--bg-surface)] transition hover:opacity-90"
              >
                + Create Bot
              </button>
              <button
                onClick={() => setActiveRoute({ kind: "marketplace" })}
                className="rounded-full border border-[var(--border-hairline)] px-4 py-1.5 text-xs font-medium transition hover:bg-[var(--bg-subtle)]"
              >
                Browse Templates
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <>
        <ChatStage
          language={data.settings.language}
          targetType={activeRoute.kind as "bot" | "channel"}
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
            if (activeRoute.kind === "bot" || activeRoute.kind === "channel") {
              setMessages(await api.getMessages(activeRoute.kind, activeRoute.id));
            }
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
    );
  };

  const viewRegistry: Record<ActiveRoute["kind"], () => React.ReactNode> = {
    bot: renderChatStage,
    channel: renderChatStage,
    tasks: () => (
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
    ),
    automations: () => (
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
    ),
    crm: () => (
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
    ),
    marketplace: () => (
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
    ),
    approvals: () => (
      <ApprovalsView
        language={data.settings.language}
        approvals={data.approvals}
        auditLogs={data.auditLogs}
        onResolve={async (id, decision) => {
          await api.resolveApproval(id, decision);
          await refreshBootstrap();
        }}
      />
    ),
    standup: () => (
      <StandupView
        language={data.settings.language}
        meetings={data.meetings}
        bots={data.bots}
        userName={data.settings.userName}
        onRefresh={async () => {
          await refreshBootstrap();
        }}
        onCallBot={async (botId) => {
          const call = await api.startVoiceCall(botId, {
            reason: "Direct voice conversation",
            initiatedBy: "user",
          });
          setActiveCall(call);
        }}
      />
    ),
    documents: () => <DocumentsView language={data.settings.language} />,
    brain: () => <BrainView language={data.settings.language} />,
    meetings: () => (
      <MeetingsView
        language={data.settings.language}
        meetings={data.meetings}
        bots={data.bots}
        onCreateMeeting={async (body) => {
          await api.createMeeting(body);
          await refreshBootstrap();
        }}
        onSendUtterance={async (id, text) => {
          await api.addMeetingUtterance(id, {
            speaker: data.settings.userName || "You",
            text,
          });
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
    ),
    ego: () => <EgoLiteView language={data.settings.language} bots={data.bots} />,
    vault: () => (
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
    ),
    settings: () => (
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
    ),
  };

  return <>{viewRegistry[activeRoute.kind]()}</>;
};
