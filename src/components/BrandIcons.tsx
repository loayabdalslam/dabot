import React from "react";
import {
  Bot as BotIcon,
  Brain,
  Code2,
  Cpu,
  Flame,
  GitBranch,
  Globe,
  HardDrive,
  Sparkles,
  Terminal,
  Zap,
} from "lucide-react";

export type BrandKey =
  | "openai"
  | "anthropic"
  | "gemini"
  | "xai"
  | "deepseek"
  | "openrouter"
  | "groq"
  | "ollama"
  | "qwen"
  | "meta"
  | "mistral"
  | "kimi"
  | "minimax"
  | "glm"
  | "nvidia"
  | "opencode"
  | "aider"
  | "asp-cli"
  | "local-demo"
  | "custom-openai"
  | "gh"
  | "node"
  | "python"
  | "powershell"
  | "git";

export function detectModelBrand(modelId: string, fallbackProviderType?: string): BrandKey {
  const m = (modelId || "").toLowerCase();
  if (m.includes("gpt-") || /^(o1|o3|o4)/.test(m) || m.includes("openai/") || m.includes("codex")) return "openai";
  if (m.includes("claude") || m.includes("anthropic/") || m === "sonnet" || m === "opus" || m === "haiku") return "anthropic";
  if (m.includes("gemini") || m.includes("gemma") || m.includes("google/")) return "gemini";
  if (m.includes("grok") || m.includes("x-ai/")) return "xai";
  if (m.includes("deepseek")) return "deepseek";
  if (m.includes("qwen")) return "qwen";
  if (m.includes("llama") || m.includes("meta-") || m.includes("muse")) return "meta";
  if (m.includes("mistral") || m.includes("mixtral") || m.includes("devstral")) return "mistral";
  if (m.includes("kimi") || m.includes("moonshot")) return "kimi";
  if (m.includes("minimax")) return "minimax";
  if (m.includes("glm") || m.includes("z-ai")) return "glm";
  if (m.includes("nemotron") || m.includes("nvidia")) return "nvidia";
  if (m.includes("opencode")) return "opencode";
  if (m.includes("phi")) return "openai";
  if (fallbackProviderType) return mapProviderTypeToBrand(fallbackProviderType);
  return "local-demo";
}

export function mapProviderTypeToBrand(typeOrCmd: string): BrandKey {
  const t = (typeOrCmd || "").toLowerCase();
  if (t.includes("openai") && t !== "custom-openai") return "openai";
  if (t.includes("anthropic") || t === "claude") return "anthropic";
  if (t.includes("gemini")) return "gemini";
  if (t.includes("xai") || t.includes("grok")) return "xai";
  if (t.includes("deepseek")) return "deepseek";
  if (t.includes("openrouter")) return "openrouter";
  if (t.includes("groq")) return "groq";
  if (t.includes("ollama")) return "ollama";
  if (t === "opencode") return "opencode";
  if (t === "codex" || t === "codex-acp") return "openai";
  if (t === "agy" || t === "antigravity") return "gemini";
  if (t === "dsh") return "deepseek";
  if (t === "aider") return "aider";
  if (t === "gh") return "gh";
  if (t === "node") return "node";
  if (t === "python") return "python";
  if (t === "powershell" || t === "pwsh") return "powershell";
  if (t === "git") return "git";
  if (t.includes("asp-cli")) return "asp-cli";
  if (t.includes("custom")) return "custom-openai";
  return "local-demo";
}

export const BrandIcon: React.FC<{ brand: BrandKey | string; size?: number; className?: string }> = ({
  brand,
  size = 16,
  className = "",
}) => {
  const key = (brand as BrandKey) || "local-demo";
  const box = { width: size, height: size };

  switch (key) {
    case "openai":
      return (
        <span
          style={box}
          className={`inline-flex shrink-0 items-center justify-center rounded-md bg-emerald-600/15 text-emerald-500 ${className}`}
        >
          <svg viewBox="0 0 24 24" className="h-[72%] w-[72%]" fill="currentColor">
            <path d="M22.28 9.82a5.98 5.98 0 0 0-.52-4.91 6.05 6.05 0 0 0-6.51-2.9A6.07 6.07 0 0 0 4.98 4.18a5.98 5.98 0 0 0-4 2.9 6.05 6.05 0 0 0 .74 7.1 5.98 5.98 0 0 0 .51 4.91 6.05 6.05 0 0 0 6.52 2.9A5.98 5.98 0 0 0 13.26 24a6.06 6.06 0 0 0 5.77-4.21 5.99 5.99 0 0 0 4-2.9 6.06 6.06 0 0 0-.75-7.07ZM13.26 22.43a4.48 4.48 0 0 1-2.88-1.04l.14-.08 4.78-2.76a.79.79 0 0 0 .4-.68v-6.74l2.02 1.17a.07.07 0 0 1 .04.06v5.58a4.5 4.5 0 0 1-4.5 4.49Zm-9.66-4.12a4.47 4.47 0 0 1-.54-3.01l.14.08 4.78 2.76a.77.77 0 0 0 .78 0l5.84-3.37v2.33a.08.08 0 0 1-.03.06L9.74 19.95a4.5 4.5 0 0 1-6.14-1.64ZM2.34 7.9a4.49 4.49 0 0 1 2.37-1.97V11.6a.77.77 0 0 0 .39.68l5.81 3.35-2.02 1.17a.08.08 0 0 1-.07 0L3.99 14a4.5 4.5 0 0 1-1.65-6.1Zm16.6 3.86-5.84-3.38 2.02-1.16a.08.08 0 0 1 .07 0l4.83 2.79a4.5 4.5 0 0 1-.7 8.1v-5.67a.79.79 0 0 0-.38-.68Zm2.01-3.02-.14-.09-4.77-2.78a.78.78 0 0 0-.79 0L9.41 9.23V6.9a.07.07 0 0 1 .03-.06l4.83-2.79a4.5 4.5 0 0 1 6.68 4.66ZM8.31 12.86l-2.02-1.16a.08.08 0 0 1-.04-.06V6.07a4.5 4.5 0 0 1 7.38-3.45l-.14.08L8.7 5.46a.79.79 0 0 0-.4.68l.01 6.72Zm1.1-2.37 2.6-1.5 2.6 1.5v3l-2.6 1.5-2.6-1.5v-3Z" />
          </svg>
        </span>
      );
    case "anthropic":
      return (
        <span
          style={box}
          className={`inline-flex shrink-0 items-center justify-center rounded-md bg-orange-500/15 text-orange-500 ${className}`}
        >
          <svg viewBox="0 0 24 24" className="h-[72%] w-[72%]" fill="currentColor">
            <path d="M13.83 3h-3.66L3.2 21h3.62l1.4-3.85h7.56L17.18 21h3.62L13.83 3Zm-4.4 10.95L12 6.8l2.57 7.15H9.43Z" />
          </svg>
        </span>
      );
    case "gemini":
      return (
        <span
          style={box}
          className={`inline-flex shrink-0 items-center justify-center rounded-md bg-blue-500/15 text-blue-500 ${className}`}
        >
          <svg viewBox="0 0 24 24" className="h-[72%] w-[72%]" fill="currentColor">
            <path d="M12 2c.4 4.9 4.1 8.6 9 9-4.9.4-8.6 4.1-9 9-.4-4.9-4.1-8.6-9-9 4.9-.4 8.6-4.1 9-9Z" />
          </svg>
        </span>
      );
    case "xai":
      return (
        <span
          style={box}
          className={`inline-flex shrink-0 items-center justify-center rounded-md bg-neutral-500/15 text-[var(--text-primary)] ${className}`}
        >
          <svg viewBox="0 0 24 24" className="h-[72%] w-[72%]" fill="currentColor">
            <path d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24H16.17l-5.21-6.82-5.97 6.82H1.68l7.73-8.84L1.25 2.25h6.83l4.71 6.23 5.45-6.23Zm-1.16 17.52h1.83L7.08 4.13H5.12l11.96 15.64Z" />
          </svg>
        </span>
      );
    case "deepseek":
      return (
        <span
          style={box}
          className={`inline-flex shrink-0 items-center justify-center rounded-md bg-indigo-500/15 text-indigo-500 ${className}`}
        >
          <Brain className="h-[70%] w-[70%]" />
        </span>
      );
    case "openrouter":
      return (
        <span
          style={box}
          className={`inline-flex shrink-0 items-center justify-center rounded-md bg-violet-500/15 text-violet-500 ${className}`}
        >
          <Globe className="h-[70%] w-[70%]" />
        </span>
      );
    case "groq":
      return (
        <span
          style={box}
          className={`inline-flex shrink-0 items-center justify-center rounded-md bg-rose-500/15 text-rose-500 ${className}`}
        >
          <Zap className="h-[70%] w-[70%]" />
        </span>
      );
    case "ollama":
      return (
        <span
          style={box}
          className={`inline-flex shrink-0 items-center justify-center rounded-md bg-amber-500/15 text-amber-500 ${className}`}
        >
          <HardDrive className="h-[70%] w-[70%]" />
        </span>
      );
    case "opencode":
      return (
        <span
          style={box}
          className={`inline-flex shrink-0 items-center justify-center rounded-md bg-cyan-500/15 text-cyan-500 ${className}`}
        >
          <Code2 className="h-[70%] w-[70%]" />
        </span>
      );
    case "qwen":
      return (
        <span
          style={box}
          className={`inline-flex shrink-0 items-center justify-center rounded-md bg-purple-500/15 text-purple-500 ${className}`}
        >
          <Sparkles className="h-[70%] w-[70%]" />
        </span>
      );
    case "mistral":
      return (
        <span
          style={box}
          className={`inline-flex shrink-0 items-center justify-center rounded-md bg-amber-600/15 text-amber-600 ${className}`}
        >
          <Flame className="h-[70%] w-[70%]" />
        </span>
      );
    case "meta":
    case "kimi":
    case "minimax":
    case "glm":
    case "nvidia":
      return (
        <span
          style={box}
          className={`inline-flex shrink-0 items-center justify-center rounded-md bg-sky-500/15 text-sky-500 ${className}`}
        >
          <Cpu className="h-[70%] w-[70%]" />
        </span>
      );
    case "gh":
    case "git":
      return (
        <span
          style={box}
          className={`inline-flex shrink-0 items-center justify-center rounded-md bg-neutral-500/15 text-[var(--text-primary)] ${className}`}
        >
          <GitBranch className="h-[70%] w-[70%]" />
        </span>
      );
    case "asp-cli":
    case "powershell":
    case "node":
    case "python":
    case "aider":
      return (
        <span
          style={box}
          className={`inline-flex shrink-0 items-center justify-center rounded-md bg-teal-500/15 text-teal-500 ${className}`}
        >
          <Terminal className="h-[70%] w-[70%]" />
        </span>
      );
    default:
      return (
        <span
          style={box}
          className={`inline-flex shrink-0 items-center justify-center rounded-md bg-neutral-500/15 text-[var(--text-secondary)] ${className}`}
        >
          <BotIcon className="h-[70%] w-[70%]" />
        </span>
      );
  }
};
