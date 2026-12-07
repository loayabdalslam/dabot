import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { ActiveRoute } from "../components/Sidebar";
import { useRealtimeEvents } from "../hooks/useRealtimeEvents";
import { api } from "../lib/api";
import type {
  BootstrapData,
  Bot,
  Channel,
  Company,
  Message,
  VoiceCallSession,
} from "../types/dabot";

export interface BotModalState {
  open: boolean;
  bot: Bot | null;
  initialSkillIds?: string[];
}

export interface CompanyModalState {
  open: boolean;
  company: Company | null;
}

export interface ChannelModalState {
  open: boolean;
  channel: Channel | null;
}

interface AppContextValue {
  data: BootstrapData | null;
  activeCompany: Company | null;
  activeRoute: ActiveRoute;
  setActiveRoute: (route: ActiveRoute) => void;
  selectRoute: (route: ActiveRoute) => void;
  messages: Message[];
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>;
  sending: boolean;
  setSending: React.Dispatch<React.SetStateAction<boolean>>;
  computerOpen: boolean;
  setComputerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  botModal: BotModalState;
  setBotModal: React.Dispatch<React.SetStateAction<BotModalState>>;
  companyModal: CompanyModalState;
  setCompanyModal: React.Dispatch<React.SetStateAction<CompanyModalState>>;
  channelModal: ChannelModalState;
  setChannelModal: React.Dispatch<React.SetStateAction<ChannelModalState>>;
  activeCall: VoiceCallSession | null;
  setActiveCall: React.Dispatch<React.SetStateAction<VoiceCallSession | null>>;
  toast: string | null;
  showToast: (msg: string) => void;
  refreshBootstrap: (companyId?: string) => Promise<BootstrapData>;
  selectCompany: (companyId: string) => Promise<void>;
  toggleLanguage: () => void;
  toggleTheme: () => void;
  handleSendMessage: (text: string) => Promise<void>;
  handleExportTemplate: (botId: string) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [data, setData] = useState<BootstrapData | null>(null);
  const [activeRoute, setActiveRoute] = useState<ActiveRoute>({ kind: "tasks" });
  const [messages, setMessages] = useState<Message[]>([]);
  const [sending, setSending] = useState(false);
  const [computerOpen, setComputerOpen] = useState(false);
  const [botModal, setBotModal] = useState<BotModalState>({ open: false, bot: null });
  const [companyModal, setCompanyModal] = useState<CompanyModalState>({
    open: false,
    company: null,
  });
  const [channelModal, setChannelModal] = useState<ChannelModalState>({
    open: false,
    channel: null,
  });
  const [activeCall, setActiveCall] = useState<VoiceCallSession | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  }, []);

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

  useRealtimeEvents({
    activeRoute,
    setMessages,
    setActiveCall,
    refreshBootstrap,
    showToast,
  });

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

  const activeCompany =
    data?.companies.find((c) => c.id === data.activeCompanyId) ||
    data?.companies[0] ||
    null;

  const selectRoute = useCallback(
    (route: ActiveRoute) => {
      setActiveRoute(route);
      if (route.kind === "bot") {
        void api.markBotRead(route.id).then(() => refreshBootstrap());
      }
    },
    [refreshBootstrap]
  );

  const selectCompany = useCallback(
    async (companyId: string) => {
      await api.selectCompany(companyId);
      const boot = await refreshBootstrap(companyId);
      setComputerOpen(false);
      if (boot.bots[0]) setActiveRoute({ kind: "bot", id: boot.bots[0].id });
      else setActiveRoute({ kind: "tasks" });
    },
    [refreshBootstrap]
  );

  const toggleLanguage = useCallback(() => {
    if (!data) return;
    void api
      .updateSettings({ language: data.settings.language === "en" ? "ar" : "en" })
      .then(() => refreshBootstrap());
  }, [data, refreshBootstrap]);

  const toggleTheme = useCallback(() => {
    if (!data) return;
    void api
      .updateSettings({ theme: data.settings.theme === "light" ? "dark" : "light" })
      .then(() => refreshBootstrap());
  }, [data, refreshBootstrap]);

  const handleSendMessage = useCallback(
    async (text: string) => {
      if (activeRoute.kind !== "bot" && activeRoute.kind !== "channel") return;
      setSending(true);
      try {
        const res = await api.sendMessage(activeRoute.kind, activeRoute.id, {
          content: text,
        });
        setMessages((prev) => {
          const next = [...prev];
          for (const item of [res.userMessage, ...res.replies]) {
            const idx = next.findIndex((m) => m.id === item.id);
            if (idx >= 0) next[idx] = item;
            else next.push(item);
          }
          return next;
        });
        await refreshBootstrap();
      } finally {
        setSending(false);
      }
    },
    [activeRoute, refreshBootstrap]
  );

  const handleExportTemplate = useCallback(
    async (botId: string) => {
      const recipe = await api.exportTemplate(botId);
      await navigator.clipboard
        ?.writeText(JSON.stringify(recipe, null, 2))
        .catch(() => {});
      showToast("Template recipe copied to clipboard (secrets stripped).");
    },
    [showToast]
  );

  return (
    <AppContext.Provider
      value={{
        data,
        activeCompany,
        activeRoute,
        setActiveRoute,
        selectRoute,
        messages,
        setMessages,
        sending,
        setSending,
        computerOpen,
        setComputerOpen,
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
        handleSendMessage,
        handleExportTemplate,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside <AppProvider>");
  return ctx;
}
