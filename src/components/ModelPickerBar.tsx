import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import type { DiscoveredCli, ProviderConfig, ReasoningEffort } from "../types/dabot";
import { BrandIcon, detectModelBrand, mapProviderTypeToBrand } from "./BrandIcons";

interface ModelPickerBarProps {
  providerId: string;
  cliId: string | null;
  model: string;
  reasoningEffort: ReasoningEffort;
  providers: ProviderConfig[];
  clis: DiscoveredCli[];
  onChange: (patch: {
    providerId?: string;
    cliId?: string | null;
    model?: string;
    reasoningEffort?: ReasoningEffort;
  }) => void;
}

const EFFORT_LEVELS: ReasoningEffort[] = ["minimal", "low", "medium", "high", "xhigh"];

export const ModelPickerBar: React.FC<ModelPickerBarProps> = ({
  providerId,
  cliId,
  model,
  reasoningEffort,
  providers,
  clis,
  onChange,
}) => {
  const [openMenu, setOpenMenu] = useState<"provider" | "cli" | "model" | null>(null);
  const [modelSearch, setModelSearch] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const installedClis = useMemo(() => clis.filter((c) => c.installed), [clis]);
  const selectableClis = useMemo(
    () => clis.filter((c) => c.installed || c.aspMode === "acp"),
    [clis]
  );
  const activeProv = providers.find((p) => p.id === providerId) || providers[0];
  const activeCli = cliId ? selectableClis.find((c) => c.id === cliId) || null : null;

  const modelList = useMemo(() => {
    const raw =
      providerId === "asp-cli" && activeCli?.supportedModels.length
        ? activeCli.supportedModels
        : activeProv?.models || [model];
    const base = raw.includes(model) ? raw : [model, ...raw];
    const q = modelSearch.trim().toLowerCase();
    return q ? base.filter((m) => m.toLowerCase().includes(q)) : base;
  }, [providerId, activeCli, activeProv, model, modelSearch]);

  const provBrand = mapProviderTypeToBrand(activeProv?.type || providerId);
  const modelBrand = detectModelBrand(model, activeCli?.command || activeProv?.type);

  return (
    <div ref={containerRef} dir="ltr" className="relative flex flex-wrap items-center gap-1 text-[11.5px]">
      {/* 1. Provider Selector with Brand Icon */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setOpenMenu((m) => (m === "provider" ? null : "provider"))}
          className="flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 font-medium transition hover:bg-[var(--bg-subtle)]"
        >
          <BrandIcon brand={provBrand} size={15} />
          <span className="max-w-[140px] truncate">{activeProv?.name || providerId}</span>
          <ChevronDown className="h-3 w-3 opacity-60" />
        </button>

        {openMenu === "provider" && (
          <div className="absolute left-0 top-full z-40 mt-1.5 w-64 overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1.5 shadow-xl">
            <div className="max-h-72 space-y-0.5 overflow-y-auto">
              {providers.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    const firstCli = installedClis[0] || null;
                    onChange({
                      providerId: p.id,
                      model:
                        p.id === "asp-cli"
                          ? firstCli?.supportedModels[0] || "auto-cli"
                          : p.defaultModel || p.models[0],
                      cliId: p.id === "asp-cli" ? cliId || firstCli?.id || null : null,
                    });
                    setOpenMenu(null);
                  }}
                  className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs ${
                    p.id === providerId ? "bg-[var(--bg-subtle)] font-semibold" : "hover:bg-[var(--bg-canvas)]"
                  }`}
                >
                  <BrandIcon brand={mapProviderTypeToBrand(p.type)} size={16} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{p.name}</div>
                    <div className="truncate text-[10px] text-[var(--text-secondary)]">
                      {p.models.length} models {p.hasApiKey ? "• Key saved" : ""}
                    </div>
                  </div>
                  {p.id === providerId && <Check className="h-3.5 w-3.5 text-emerald-500" />}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 2. CLI Selector (when ASP User CLI Bridge is chosen) */}
      {providerId === "asp-cli" && (
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu((m) => (m === "cli" ? null : "cli"))}
            className="flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-[11px] transition hover:bg-[var(--bg-subtle)]"
          >
            <BrandIcon brand={mapProviderTypeToBrand(activeCli?.command || "asp-cli")} size={14} />
            <span>{activeCli?.command || "Choose CLI"}</span>
            <ChevronDown className="h-3 w-3 opacity-60" />
          </button>

          {openMenu === "cli" && (
            <div className="absolute left-0 top-full z-40 mt-1.5 w-64 overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1.5 shadow-xl">
              <div className="max-h-64 space-y-0.5 overflow-y-auto">
                {selectableClis.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onChange({
                        cliId: c.id,
                        ...(c.supportedModels.length ? { model: c.supportedModels[0] } : {}),
                      });
                      setOpenMenu(null);
                    }}
                    className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs ${
                      c.id === cliId ? "bg-[var(--bg-subtle)] font-semibold" : "hover:bg-[var(--bg-canvas)]"
                    }`}
                  >
                    <BrandIcon brand={mapProviderTypeToBrand(c.command)} size={16} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 truncate font-mono">
                        <span className="truncate">{c.name || c.command}</span>
                        {!c.installed && (
                          <span className="rounded bg-amber-500/15 px-1 py-0.2 text-[9px] font-sans text-amber-600 dark:text-amber-400">
                            not installed
                          </span>
                        )}
                      </div>
                      <div className="truncate text-[10px] text-[var(--text-secondary)]">
                        {c.command} · {c.supportedModels.length} models
                      </div>
                    </div>
                    {c.id === cliId && <Check className="h-3.5 w-3.5 text-emerald-500" />}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. Searchable Model Selector with Brand Icons */}
      <div className="relative">
        <button
          type="button"
          onClick={() => {
            setModelSearch("");
            setOpenMenu((m) => (m === "model" ? null : "model"));
          }}
          className="flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-[11px] transition hover:bg-[var(--bg-subtle)]"
          title="Select Model"
        >
          <BrandIcon brand={modelBrand} size={14} />
          <span className="max-w-[160px] truncate">{model}</span>
          <ChevronDown className="h-3 w-3 opacity-60" />
        </button>

        {openMenu === "model" && (
          <div className="absolute left-0 top-full z-40 mt-1.5 w-72 overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2 shadow-xl">
            <div className="relative mb-1.5">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]" />
              <input
                autoFocus
                value={modelSearch}
                onChange={(e) => setModelSearch(e.target.value)}
                placeholder="Search models..."
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-1.5 pl-8 pr-2.5 text-xs outline-none"
              />
            </div>
            <div className="max-h-72 space-y-0.5 overflow-y-auto">
              {modelList.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    onChange({ model: m });
                    setOpenMenu(null);
                  }}
                  className={`flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left font-mono text-[11px] ${
                    m === model ? "bg-[var(--bg-subtle)] font-semibold" : "hover:bg-[var(--bg-canvas)]"
                  }`}
                >
                  <BrandIcon brand={detectModelBrand(m, activeCli?.command || activeProv?.type)} size={15} />
                  <span className="truncate flex-1">{m}</span>
                  {m === model && <Check className="h-3.5 w-3.5 text-emerald-500" />}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 4. Thinking / Reasoning Effort */}
      <select
        value={reasoningEffort}
        onChange={(e) => onChange({ reasoningEffort: e.target.value as ReasoningEffort })}
        className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium outline-none hover:bg-[var(--bg-subtle)]"
        title="Thinking / Reasoning Effort"
      >
        {EFFORT_LEVELS.map((lv) => (
          <option key={lv} value={lv} className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
            {lv}
          </option>
        ))}
      </select>
    </div>
  );
};
