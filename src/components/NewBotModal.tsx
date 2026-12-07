import React, { useMemo, useState } from "react";
import { Check, Layers, Search, Trash2, X } from "lucide-react";
import type { AgencySkill, Bot, BotShape, DiscoveredCli, ProviderConfig, ReasoningEffort } from "../types/dabot";
import { BotMark } from "./BotMark";
import { BrandIcon, detectModelBrand, mapProviderTypeToBrand } from "./BrandIcons";

interface NewBotModalProps {
  initialBot: Bot | null;
  initialSkillIds?: string[];
  skills?: AgencySkill[];
  providers: ProviderConfig[];
  clis: DiscoveredCli[];
  onClose: () => void;
  onSave: (payload: Partial<Bot>, existingId?: string) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
}

const SHAPES: BotShape[] = ["circle", "square", "cloud", "pill", "blob", "hex"];
const COLORS = [
  "#4DB8A7",
  "#6E56CF",
  "#EC4899",
  "#2563EB",
  "#22C55E",
  "#EA580C",
  "#0F766E",
  "#6366F1",
  "#F59E0B",
  "#111827",
];

export const NewBotModal: React.FC<NewBotModalProps> = ({
  initialBot,
  initialSkillIds,
  skills = [],
  providers,
  clis,
  onClose,
  onSave,
  onDelete,
}) => {
  const [name, setName] = useState(initialBot?.name || "");
  const [title, setTitle] = useState(initialBot?.title || "");
  const [description, setDescription] = useState(initialBot?.description || "");
  const [skillIds, setSkillIds] = useState<string[]>(initialBot?.skillIds || initialSkillIds || []);
  const [skillSearch, setSkillSearch] = useState("");
  const [skillDept, setSkillDept] = useState("All");
  const [category, setCategory] = useState(initialBot?.category || "General");
  const [shape, setShape] = useState<BotShape>(initialBot?.shape || "circle");
  const [color, setColor] = useState(initialBot?.color || "#4DB8A7");
  const [pinned, setPinned] = useState(initialBot?.pinned || false);
  const [providerId, setProviderId] = useState(initialBot?.providerId || "local-demo");
  const [model, setModel] = useState(initialBot?.model || "dabot-auto");
  const [cliId, setCliId] = useState<string>(initialBot?.cliId || "");
  const [reasoningEffort, setReasoningEffort] = useState<ReasoningEffort>(initialBot?.reasoningEffort || "medium");
  const [timeoutSeconds, setTimeoutSeconds] = useState(String(initialBot?.timeoutSeconds || 60));
  const [rateLimitPerMinute, setRateLimitPerMinute] = useState(String(initialBot?.rateLimitPerMinute || 20));
  const allowHostComputerUse = false; // Computer Use removed: bots only get Browser Use
  const [proactiveEnabled, setProactiveEnabled] = useState(initialBot?.proactiveEnabled !== false);
  const [proactiveIntervalMinutes, setProactiveIntervalMinutes] = useState(String(initialBot?.proactiveIntervalMinutes || 15));
  const [naturalRules, setNaturalRules] = useState(
    initialBot?.naturalRules ||
      "Ask for approval before sending external messages, spending money, deleting files, or publishing."
  );

  const selectedProvider = providers.find((p) => p.id === providerId);
  const installedClis = clis.filter((c) => c.installed);
  const selectableClis = clis.filter((c) => c.installed || c.aspMode === "acp");

  const skillDepts = useMemo(
    () => ["All", ...Array.from(new Set(skills.map((s) => s.category)))],
    [skills]
  );

  const filteredSkills = useMemo(() => {
    const q = skillSearch.trim().toLowerCase();
    return skills
      .filter((s) => {
        if (skillDept !== "All" && s.category !== skillDept) return false;
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.category.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q)
        );
      })
      .slice(0, 40);
  }, [skills, skillSearch, skillDept]);

  const toggleSkill = (skill: AgencySkill) => {
    const exists = skillIds.includes(skill.id);
    const next = exists ? skillIds.filter((x) => x !== skill.id) : [...skillIds, skill.id];
    setSkillIds(next);
    if (!exists && !name.trim()) {
      setName(skill.name);
      setTitle(skill.vibe || skill.description.slice(0, 80));
      setDescription(skill.description);
      setCategory(skill.category);
      setColor(skill.color);
      setShape(skill.shape);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onSave(
      {
        name: name.trim(),
        title: title.trim() || "Autonomous AI Teammate",
        description: description.trim() || "Helps with multi-step workflows on its own computer.",
        category,
        shape,
        color,
        pinned,
        providerId,
        model,
        cliId: providerId === "asp-cli" ? cliId || installedClis[0]?.id || null : null,
        reasoningEffort,
        timeoutSeconds: Number(timeoutSeconds || 60),
        rateLimitPerMinute: Number(rateLimitPerMinute || 20),
        allowHostComputerUse,
        proactiveEnabled,
        proactiveIntervalMinutes: Number(proactiveIntervalMinutes || 15),
        naturalRules,
        skillIds,
      },
      initialBot?.id
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <BotMark shape={shape} color={color} size={42} />
            <div>
              <h2 className="text-lg font-semibold">{initialBot ? `Edit ${initialBot.name}` : "Meet your new Bot"}</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Name, role, instructions, ASP/Provider binding, and natural-language rules.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-3.5 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-[var(--text-secondary)]">Name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Tech Demos"
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 outline-none focus:border-[var(--text-primary)]"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-[var(--text-secondary)]">Title</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Daily X tech scout"
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 outline-none focus:border-[var(--text-primary)]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-[var(--text-secondary)]">Description / Job Prompt</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the workflow this Bot owns..."
              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 outline-none focus:border-[var(--text-primary)]"
            />
          </div>

          {/* Multi-Skill Picker (agency-agents) */}
          {skills.length > 0 && (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 font-semibold">
                  <Layers className="h-3.5 w-3.5" />
                  <span>Agency Skills ({skillIds.length} attached)</span>
                </div>
                <span className="text-[10.5px] text-[var(--text-secondary)]">
                  Attach 1 or multiple skills to this Bot
                </span>
              </div>

              {skillIds.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {skillIds.map((sid) => {
                    const sk = skills.find((x) => x.id === sid);
                    if (!sk) return null;
                    return (
                      <button
                        type="button"
                        key={sid}
                        onClick={() => toggleSkill(sk)}
                        className="flex items-center gap-1 rounded-full bg-[var(--text-primary)] px-2.5 py-1 text-[10.5px] font-medium text-[var(--bg-surface)]"
                      >
                        <span>{sk.emoji}</span>
                        <span>{sk.name}</span>
                        <X className="h-3 w-3 opacity-80" />
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="mt-2.5 flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  <input
                    value={skillSearch}
                    onChange={(e) => setSkillSearch(e.target.value)}
                    placeholder="Search 280+ agency-agents skills..."
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-1.5 pr-3 pl-8 text-[11px] outline-none"
                  />
                </div>
                <select
                  value={skillDept}
                  onChange={(e) => setSkillDept(e.target.value)}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] outline-none"
                >
                  {skillDepts.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mt-2 grid max-h-36 grid-cols-2 gap-1.5 overflow-y-auto pr-1">
                {filteredSkills.map((sk) => {
                  const picked = skillIds.includes(sk.id);
                  return (
                    <button
                      type="button"
                      key={sk.id}
                      onClick={() => toggleSkill(sk)}
                      className={`flex items-center justify-between gap-1.5 rounded-xl border px-2.5 py-1.5 text-left text-[11px] transition ${
                        picked
                          ? "border-[var(--text-primary)] bg-[var(--bg-subtle)] font-semibold"
                          : "border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)]"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate">
                          {sk.emoji} {sk.name}
                        </div>
                        <div className="truncate text-[9.5px] text-[var(--text-secondary)]">{sk.category}</div>
                      </div>
                      {picked && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Shape & Color Picker */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block font-medium text-[var(--text-secondary)]">Bot Shape</label>
              <div className="flex flex-wrap gap-1.5">
                {SHAPES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setShape(s)}
                    className={`rounded-full px-2.5 py-1 capitalize transition ${
                      shape === s
                        ? "bg-[var(--text-primary)] text-[var(--bg-surface)]"
                        : "border border-[var(--border-hairline)]"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block font-medium text-[var(--text-secondary)]">Color</label>
              <div className="flex flex-wrap gap-1.5">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className={`h-6 w-6 rounded-full transition ${
                      color === c ? "ring-2 ring-[var(--text-primary)] ring-offset-2" : ""
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Provider & CLI binding */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
                <BrandIcon brand={mapProviderTypeToBrand(selectedProvider?.type || providerId)} size={14} />
                <span>AI Provider / Protocol</span>
              </label>
              <select
                value={providerId}
                onChange={(e) => {
                  const id = e.target.value;
                  setProviderId(id);
                  const prov = providers.find((p) => p.id === id);
                  if (prov) setModel(prov.defaultModel);
                }}
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 outline-none"
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            {providerId === "asp-cli" ? (
              <div>
                <label className="mb-1 flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
                  <BrandIcon brand={mapProviderTypeToBrand(installedClis.find((c) => c.id === cliId)?.command || "asp-cli")} size={14} />
                  <span>Bind User CLI</span>
                </label>
                <select
                  value={cliId}
                  onChange={(e) => {
                    const next = installedClis.find((c) => c.id === e.target.value);
                    setCliId(e.target.value);
                    if (next?.supportedModels.length) setModel(next.supportedModels[0]);
                  }}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 outline-none"
                >
                  <option value="">Auto-select installed CLI</option>
                  {selectableClis.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.command}){c.installed ? "" : " — not installed"}
                    </option>
                  ))}
                </select>
                {cliId && (
                  <select
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-[11px] outline-none"
                  >
                    {(selectableClis.find((c) => c.id === cliId)?.supportedModels || [model]).map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ) : (
              <div>
                <label className="mb-1 flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
                  <BrandIcon brand={detectModelBrand(model, selectedProvider?.type)} size={14} />
                  <span>Model</span>
                </label>
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono outline-none"
                >
                  {!(selectedProvider?.models || []).includes(model) && <option value={model}>{model}</option>}
                  {(selectedProvider?.models || []).map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Reasoning Effort, Timeout & Rate Limit */}
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="mb-1 block font-medium text-[var(--text-secondary)]">Thinking Effort</label>
              <select
                value={reasoningEffort}
                onChange={(e) => setReasoningEffort(e.target.value as ReasoningEffort)}
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 outline-none"
              >
                <option value="minimal">minimal</option>
                <option value="low">low</option>
                <option value="medium">medium</option>
                <option value="high">high</option>
                <option value="xhigh">xhigh</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-[var(--text-secondary)]">Timeout (sec)</label>
              <input
                type="number"
                min={5}
                value={timeoutSeconds}
                onChange={(e) => setTimeoutSeconds(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-[var(--text-secondary)]">Rate Limit (/min)</label>
              <input
                type="number"
                min={1}
                value={rateLimitPerMinute}
                onChange={(e) => setRateLimitPerMinute(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={proactiveEnabled}
                onChange={(e) => setProactiveEnabled(e.target.checked)}
              />
              <span>Proactive Outreach every</span>
            </label>
            <input
              type="number"
              min={2}
              value={proactiveIntervalMinutes}
              onChange={(e) => setProactiveIntervalMinutes(e.target.value)}
              className="w-16 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-center font-mono"
            />
            <span className="text-[var(--text-secondary)]">min</span>
          </div>

          <div>
            <label className="mb-1 block font-medium text-[var(--text-secondary)]">
              Natural-Language Rules & Guardrails
            </label>
            <textarea
              rows={2}
              value={naturalRules}
              onChange={(e) => setNaturalRules(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 outline-none"
            />
          </div>

          <div className="flex items-center justify-between pt-1">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
              <span>Pin to top 3 teammates</span>
            </label>

            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1"
            >
              {["General", "Product", "Engineering", "Sales", "Marketing", "Design", "Finance & Ops", "Support", "Data"].map(
                (c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                )
              )}
            </select>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-between border-t border-[var(--border-hairline)] pt-4">
          {initialBot && onDelete ? (
            <button
              type="button"
              onClick={async () => {
                await onDelete(initialBot.id);
                onClose();
              }}
              className="flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-500/10"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Bot
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-[var(--border-hairline)] px-4 py-1.5 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-full bg-[var(--text-primary)] px-5 py-1.5 text-xs font-medium text-[var(--bg-surface)]"
            >
              {initialBot ? "Save Changes" : "Create Bot"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
