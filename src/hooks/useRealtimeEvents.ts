import { useEffect } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { ActiveRoute } from "../components/Sidebar";
import { connectWebSocket } from "../lib/api";
import type {
  BootstrapData,
  Message,
  MessageDeltaEvent,
  MessageStepEvent,
  RunStep,
  VoiceCallSession,
} from "../types/dabot";

interface UseRealtimeEventsOptions {
  activeRoute: ActiveRoute;
  setMessages: Dispatch<SetStateAction<Message[]>>;
  setActiveCall: Dispatch<SetStateAction<VoiceCallSession | null>>;
  refreshBootstrap: (companyId?: string) => Promise<BootstrapData>;
  showToast: (msg: string) => void;
}

const BOOTSTRAP_REFRESH_EVENTS = new Set([
  "bot.status",
  "bot.proactive",
  "approval.created",
  "approval.resolved",
  "routine.ran",
  "automation.ran",
  "task.updated",
  "crm.updated",
  "meeting.updated",
  "channel.created",
  "channel.updated",
  "company.created",
]);

/**
 * Subscribes to the backend WebSocket event stream and updates messages,
 * live call state, toast alerts, and bootstrap snapshots.
 */
export function useRealtimeEvents({
  activeRoute,
  setMessages,
  setActiveCall,
  refreshBootstrap,
  showToast,
}: UseRealtimeEventsOptions): void {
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
        const d = payload as MessageDeltaEvent;
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== d.messageId) return m;
            const cardPayload = { ...(m.cardPayload || {}) };
            let content = m.content;
            if (d.replaceText !== undefined) content = d.replaceText;
            if (d.textDelta) content += d.textDelta;
            if (d.thinkingDelta) {
              cardPayload.thinking = String(cardPayload.thinking || "") + d.thinkingDelta;
            }
            return { ...m, content, cardPayload };
          })
        );
      } else if (event === "message.step") {
        const d = payload as MessageStepEvent;
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== d.messageId) return m;
            const cardPayload = { ...(m.cardPayload || {}) };
            const steps = Array.isArray(cardPayload.steps)
              ? [...(cardPayload.steps as RunStep[])]
              : [];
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
          if (prev.some((m) => m.id === msg.id)) {
            return prev.map((m) => (m.id === msg.id ? msg : m));
          }
          if (activeRoute.kind === msg.targetType && activeRoute.id === msg.targetId) {
            return [...prev, msg];
          }
          return prev;
        });
        void refreshBootstrap();
      } else if (event === "permission.requested") {
        const p = payload as { approval?: { botName?: string; title?: string } };
        showToast(
          `🔐 ${p.approval?.botName || "A bot"} needs your permission: ${
            p.approval?.title || "action"
          }`
        );
        void refreshBootstrap();
      } else if (event === "call.incoming" || event === "call.updated") {
        const call = payload as VoiceCallSession;
        setActiveCall(call.status === "ended" ? null : call);
        void refreshBootstrap();
      } else if (BOOTSTRAP_REFRESH_EVENTS.has(event)) {
        void refreshBootstrap();
      }
    });

    return () => ws.close();
  }, [activeRoute, refreshBootstrap, setActiveCall, setMessages, showToast]);
}
