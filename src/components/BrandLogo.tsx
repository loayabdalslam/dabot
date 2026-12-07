import React from "react";

interface OutboxLogoProps {
  size?: number;
  animated?: boolean;
  className?: string;
}

export const OutboxLogo: React.FC<OutboxLogoProps> = ({
  size = 28,
  animated = true,
  className = "",
}) => {
  const radius = Math.max(7, Math.round(size * 0.26));
  return (
    <div
      style={{ width: size, height: size, borderRadius: radius }}
      className={`relative flex shrink-0 items-center justify-center overflow-hidden bg-[#0F172A] shadow-sm ring-1 ring-indigo-400/35 ${
        animated ? "outbox-logo-glow" : ""
      } ${className}`}
    >
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-indigo-500/25 via-cyan-500/15 to-emerald-500/20" />
      <svg
        width={Math.round(size * 0.84)}
        height={Math.round(size * 0.84)}
        viewBox="0 0 256 256"
        fill="none"
        className="relative z-10"
      >
        <defs>
          <linearGradient id="brandMarkGrad" x1="48" y1="48" x2="208" y2="208" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#818CF8" />
            <stop offset="50%" stopColor="#22D3EE" />
            <stop offset="100%" stopColor="#34D399" />
          </linearGradient>
        </defs>
        <path
          d="M64 102C72 68 100 50 128 50C156 50 184 68 192 102"
          stroke="url(#brandMarkGrad)"
          strokeWidth="12"
          strokeLinecap="round"
        />
        <path
          d="M192 154C184 188 156 206 128 206C100 206 72 188 64 154"
          stroke="url(#brandMarkGrad)"
          strokeOpacity="0.55"
          strokeWidth="12"
          strokeLinecap="round"
        />
        <path
          d="M128 66L176 112L152 174H104L80 112L128 66Z"
          fill="url(#brandMarkGrad)"
          fillOpacity="0.22"
          stroke="#FFFFFF"
          strokeWidth="13"
          strokeLinejoin="round"
        />
        <path
          d="M128 98V144M108 118L128 98L148 118"
          stroke="#FFFFFF"
          strokeWidth="13"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="62" cy="128" r="11" fill="#38BDF8" />
        <circle cx="194" cy="128" r="11" fill="#34D399" />
      </svg>
    </div>
  );
};
