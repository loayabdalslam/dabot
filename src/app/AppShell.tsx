import React from "react";
import { OutboxLogo } from "../components/BrandLogo";
import { CompanyModal } from "../components/CompanyModal";
import { NewBotModal } from "../components/NewBotModal";
import { NewGroupChatModal } from "../components/NewGroupChatModal";
import { OnboardingWizard } from "../components/OnboardingWizard";
import { Sidebar } from "../components/Sidebar";
import { TitleBar } from "../components/TitleBar";
import { VoiceCallOverlay } from "../components/VoiceCallOverlay";
import { api } from "../lib/api";
import { useApp } from "../state/AppContext";
import { MainViewOutlet } from "./viewRegistry";

export const AppShell: React.FC = () => {
  const {
    data,
    activeCompany,
    activeRoute,
    setActiveRoute,
    selectRoute,
    setMessages,
    botModal,
    setBotModal,
    companyModal,
    setCompanyModal,
    channelModal,
    setChannelModal,
    activeCall,
    setActiveCall,
    toast,
    showToast,
    refreshBootstrap,
    selectCompany,
    toggleLanguage,
    toggleTheme,
  } = useApp();

  if (!data) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3 bg-[var(--bg-canvas)] text-sm text-[var(--text-secondary)]">
        <OutboxLogo size={44} animated />
        <span className="font-medium tracking-tight">Starting OutboxAgents & ASP Runtime…</span>
      </div>
    );
  }

  const pendingApprovals = data.approvals.filter((a) => a.status === "pending");
  const installedClisCount = data.clis.filter((c) => c.installed).length;

  if (!data.settings.onboardingCompleted || data.companies.length === 0) {
    return (
      <div className="flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        <TitleBar
          language={data.settings.language}
          theme={data.settings.theme}
          pendingApprovalsCount={0}
          installedClisCount={installedClisCount}
          onToggleLanguage={toggleLanguage}
          onToggleTheme={toggleTheme}
          onOpenApprovals={() => {}}
          onOpenSettings={() => {}}
        />
        <OnboardingWizard
          language={data.settings.language}
          providers={data.providers}
          clis={data.clis}
          templates={data.templates}
          skills={data.skills || []}
          onToggleLanguage={toggleLanguage}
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

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <TitleBar
        language={data.settings.language}
        theme={data.settings.theme}
        pendingApprovalsCount={pendingApprovals.length}
        installedClisCount={installedClisCount}
        onToggleLanguage={toggleLanguage}
        onToggleTheme={toggleTheme}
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
          dealsCount={
            data.crmDeals.filter((d) => d.stage !== "won" && d.stage !== "lost").length
          }
          automationsCount={data.automations.filter((a) => a.enabled).length}
          onSelectCompany={selectCompany}
          onOpenNewCompany={() => setCompanyModal({ open: true, company: null })}
          onEditCompany={(c) => setCompanyModal({ open: true, company: c })}
          onSelectRoute={selectRoute}
          onOpenNewBot={() => setBotModal({ open: true, bot: null })}
          onCreateChannel={() => setChannelModal({ open: true, channel: null })}
        />

        <main className="flex min-w-0 flex-1 overflow-hidden bg-[var(--bg-canvas)]">
          <MainViewOutlet />
        </main>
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
              const created = await api.createBot({
                ...payload,
                companyId: activeCompany?.id,
              });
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
                void api
                  .discussChannel(ch.id, {
                    topic: body.initialRoundtableTopic,
                    rounds: 1,
                  })
                  .then(async () => {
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
        <div className="fixed bottom-5 right-5 z-50 rounded-full border border-[var(--border-hairline)] bg-[var(--text-primary)] px-4 py-2 text-xs font-medium text-[var(--bg-surface)] shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
};
