import React from "react";
import type { BotShape, BotStatus } from "../types/dabot";

interface BotMarkProps {
  shape: BotShape;
  color: string;
  size?: number;
  status?: BotStatus;
  className?: string;
}

export const BotMark: React.FC<BotMarkProps> = ({
  shape,
  color,
  size = 38,
  status = "idle",
  className = "",
}) => {
  const isActive = status === "exploring" || status === "thinking" || status === "working";
  const isWaiting = status === "waiting_approval";

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center ${
        isActive ? "dabot-working-float" : ""
      } ${className}`}
      style={{ width: size, height: size }}
    >
      <svg
        viewBox="0 0 100 100"
        width={size}
        height={size}
        className="overflow-visible drop-shadow-[0_2px_6px_rgba(0,0,0,0.08)]"
      >
        {shape === "circle" && <circle cx="50" cy="50" r="42" fill={color} />}

        {shape === "square" && (
          <rect
            x="11"
            y="11"
            width="78"
            height="78"
            rx="22"
            transform="rotate(-8 50 50)"
            fill={color}
          />
        )}

        {shape === "cloud" && (
          <path
            d="M50 10 C62 10 68 18 74 20 C82 22 90 30 89 41 C88 48 93 56 88 66 C83 75 74 79 68 85 C59 92 43 92 34 85 C27 80 18 76 13 67 C8 57 12 49 11 41 C10 30 18 22 27 20 C33 18 39 10 50 10 Z"
            fill={color}
          />
        )}

        {shape === "pill" && (
          <rect
            x="14"
            y="21"
            width="72"
            height="58"
            rx="29"
            transform="rotate(6 50 50)"
            fill={color}
          />
        )}

        {shape === "blob" && (
          <path
            d="M49 12 C69 11 86 24 88 45 C90 65 77 86 54 88 C32 90 12 78 11 56 C10 34 28 13 49 12 Z"
            fill={color}
          />
        )}

        {shape === "hex" && (
          <path
            d="M50 10 C61 10 81 21 86 32 C91 43 91 57 86 68 C81 79 61 90 50 90 C39 90 19 79 14 68 C9 57 9 43 14 32 C19 21 39 10 50 10 Z"
            fill={color}
          />
        )}

        {/* Signature capsule eyes */}
        <g
          className="dabot-eyes-blink"
          transform={shape === "square" ? "rotate(-8 50 50)" : shape === "pill" ? "rotate(6 50 50)" : undefined}
        >
          <rect x="37" y="40" width="7.5" height="16" rx="3.75" fill="#FFFFFF" />
          <rect x="55" y="40" width="7.5" height="16" rx="3.75" fill="#FFFFFF" />
        </g>
      </svg>

      {isActive && (
        <span
          className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[var(--bg-surface)] bg-emerald-500"
          title={status}
        >
          <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400 opacity-75" />
        </span>
      )}

      {isWaiting && (
        <span
          className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[var(--bg-surface)] bg-amber-500"
          title="Needs your yes"
        />
      )}
    </div>
  );
};
