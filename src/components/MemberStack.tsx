import React from "react";
import type { Bot } from "../types/dabot";
import { BotMark } from "./BotMark";

/**
 * Overlapping avatars for the members of a group chat: at most `max` icons, then a "+N" chip
 * for the rest (its tooltip lists the hidden members).
 */
export const MemberStack: React.FC<{ members: Bot[]; max?: number; size?: number; className?: string }> = ({
  members,
  max = 3,
  size = 22,
  className = "",
}) => {
  if (members.length === 0) return null;
  const shown = members.slice(0, max);
  const hidden = members.slice(max);
  return (
    <div className={`flex shrink-0 items-center ${className}`} aria-label={`${members.length} members`}>
      {shown.map((m, i) => (
        <span
          key={m.id}
          title={`${m.name}${m.title ? ` · ${m.title}` : ""}`}
          className="inline-flex rounded-full bg-[var(--bg-surface)] ring-2 ring-[var(--bg-surface)]"
          style={{ marginInlineStart: i === 0 ? 0 : -size * 0.3 }}
        >
          <BotMark shape={m.shape} color={m.color} size={size} />
        </span>
      ))}
      {hidden.length > 0 && (
        <span
          title={hidden.map((m) => m.name).join(", ")}
          className="inline-flex items-center justify-center rounded-full bg-[var(--bg-subtle)] font-semibold text-[var(--text-secondary)] ring-2 ring-[var(--bg-surface)]"
          style={{ width: size, height: size, fontSize: Math.max(9, size * 0.42), marginInlineStart: -size * 0.3 }}
        >
          +{hidden.length}
        </span>
      )}
    </div>
  );
};
