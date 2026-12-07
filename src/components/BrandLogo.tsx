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
  const radius = Math.max(6, Math.round(size * 0.25));
  return (
    <div
      style={{ width: size, height: size, borderRadius: radius }}
      className={`relative flex shrink-0 items-center justify-center overflow-hidden shadow-xs ${
        animated ? "outbox-gradient-bg outbox-gradient-ring" : "bg-indigo-600"
      } ${className}`}
    >
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/25 to-transparent" />
      <svg
        width={Math.round(size * 0.68)}
        height={Math.round(size * 0.68)}
        viewBox="0 0 256 256"
        fill="none"
        className="relative z-10"
      >
        <path
          d="M52 146V176C52 190.359 63.6406 202 78 202H178C192.359 202 204 190.359 204 176V146"
          stroke="#FFFFFF"
          strokeWidth="22"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M128 158V54" stroke="#FFFFFF" strokeWidth="22" strokeLinecap="round" />
        <path
          d="M84 98L128 52L172 98"
          stroke="#FFFFFF"
          strokeWidth="22"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="94" cy="172" r="9.5" fill="#A5F3FC" />
        <circle cx="162" cy="172" r="9.5" fill="#A5F3FC" />
      </svg>
    </div>
  );
};
