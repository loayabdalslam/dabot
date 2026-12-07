import fs from "node:fs";
import path from "node:path";

export interface BuiltinSkill {
  id: string;
  name: string;
  nameAr: string;
  category: string;
  description: string;
  descriptionAr: string;
  playbook: string;
}

export interface ForecastedPrompt {
  id: string;
  domain: string;
  prompt: string;
  builtinSkillId: string;
  recommendedActions: string[];
  antiDriftRule: string;
}

export const BUILTIN_CORE_SKILLS: BuiltinSkill[] = [
  {
    id: "builtin-anti-drift-core",
    name: "Anti-Drift Execution Loop",
    nameAr: "منع التشتت وتنفيذ المهام الثقيلة",
    category: "Core",
    description: "Keeps the agent locked on the user's actual goal during heavy multi-step tasks: Plan -> Act -> Verify -> Report.",
    descriptionAr: "يمنع تشتت الإيجينت بين المطلوب والواقع في المهام الثقيلة عبر دورة: تخطيط ← تنفيذ ← تحقق فعلي ← تقرير.",
    playbook: [
      "1. State Goal & Plan: Before heavy work, identify the exact deliverable and break it into small verifiable steps.",
      "2. Ground Truth Check: Compare what you THINK happened vs. what tool outputs ACTUALLY returned. Never assume an action succeeded without seeing its output.",
      "3. Single-Loop Focus: Finish or verify the current step before jumping to unrelated tangents. If a step fails, diagnose once and adapt.",
    ].join("\n"),
  },
  {
    id: "builtin-ego-browser-master",
    name: "Ego Lite Browser Mastery",
    nameAr: "إتقان مهام المتصفح (Ego Lite)",
    category: "Browser",
    description: "Reliable browser workflow: open URL -> read DOM text -> click/type/scroll -> re-read to verify.",
    descriptionAr: "تنفيذ مهام المتصفح بدقة: فتح الرابط ← قراءة المحتوى ← الضغط أو الكتابة ← التحقق من النتيجة.",
    playbook: [
      "1. Always follow: browser_open -> browser_read BEFORE clicking or typing so you know the real page state.",
      "2. After browser_click or browser_type, run browser_read (or check returned title/URL) to confirm the page actually changed.",
      "3. If a selector/text click fails once, use browser_scroll or browser_read to inspect visible labels rather than repeating the same blind click.",
    ].join("\n"),
  },
  {
    id: "builtin-outreach-sales",
    name: "Outreach & Sales Pipeline",
    nameAr: "المبيعات والتواصل والـ CRM",
    category: "Sales & Outreach",
    description: "Signal-based outreach drafting, CRM contact/deal logging, and strict approval before external sends.",
    descriptionAr: "صياغة رسائل تواصل مخصصة، تسجيل العملاء والصفقات في الـ CRM، وطلب الموافقة قبل أي إرسال خارجي.",
    playbook: [
      "1. Research prospect context first; avoid generic fluff.",
      "2. Log qualified contacts/deals via create_contact / create_deal / update_deal_stage.",
      "3. Never send external emails/DMs silently — draft clearly and respect approval gates.",
    ].join("\n"),
  },
  {
    id: "builtin-marketing-growth",
    name: "Marketing & Content Engine",
    nameAr: "التسويق والمحتوى والنمو",
    category: "Marketing",
    description: "GTM plans, landing-page audits, ad copy, and bilingual (AR/EN) campaign assets.",
    descriptionAr: "خطط الإطلاق، تدقيق صفحات الهبوط، الإعلانات، والمحتوى بالعربي والإنجليزي.",
    playbook: [
      "1. Align every campaign with ICP, channel, offer, and measurable KPI.",
      "2. When auditing a URL, browse it first with browser_open + browser_read.",
      "3. Deliver ready-to-publish copy (hooks, body, CTA) in the user's language.",
    ].join("\n"),
  },
  {
    id: "builtin-management-ops",
    name: "Management & Task Decomposer",
    nameAr: "الإدارة وتقسيم المهام",
    category: "Management",
    description: "Turns broad executive goals into prioritized tasks with clear owners and completion tracking.",
    descriptionAr: "تحويل الأهداف الكبيرة إلى مهام واضحة بأولويات ومسؤوليات ونسب إنجاز.",
    playbook: [
      "1. Use create_task for concrete deliverables with priority (high/medium/low).",
      "2. Update progress with update_task as work completes.",
      "3. Surface blockers concisely instead of hiding them.",
    ].join("\n"),
  },
  {
    id: "builtin-research-verify",
    name: "Live Research & Verification",
    nameAr: "البحث الحي والتحقق من الحقائق",
    category: "Research",
    description: "Multi-pass web verification with exact observed URLs and zero fabricated claims.",
    descriptionAr: "بحث متعدد المصادر مع ذكر الروابط الفعلية وعدم اختلاق أي أرقام أو حقائق.",
    playbook: [
      "1. Cite only URLs, numbers, and facts directly observed in tool/browser output.",
      "2. Clearly separate verified observations from recommendations or estimates.",
    ].join("\n"),
  },
];

let cachedPrompts: ForecastedPrompt[] | null = null;

function resolvePromptsPath(): string {
  const baseDir = typeof __dirname !== "undefined" ? __dirname : process.cwd();
  const candidates = [
    path.join(process.cwd(), "server", "data", "builtin-1000-prompts.json"),
    path.join(baseDir, "..", "data", "builtin-1000-prompts.json"),
    path.join(baseDir, "..", "..", "server", "data", "builtin-1000-prompts.json"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return candidates[0];
}

export function loadForecastedPrompts(): ForecastedPrompt[] {
  if (cachedPrompts) return cachedPrompts;
  try {
    const file = resolvePromptsPath();
    if (!fs.existsSync(file)) {
      cachedPrompts = [];
      return cachedPrompts;
    }
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    cachedPrompts = Array.isArray(parsed) ? (parsed as ForecastedPrompt[]) : [];
    return cachedPrompts;
  } catch {
    cachedPrompts = [];
    return cachedPrompts;
  }
}

export function searchForecastedPrompts(query = "", domain = "All", limit = 50) {
  const all = loadForecastedPrompts();
  const q = query.trim().toLowerCase();
  const domains = Array.from(new Set(all.map((p) => p.domain)));
  const filtered = all.filter((p) => {
    if (domain && domain !== "All" && p.domain !== domain) return false;
    if (!q) return true;
    return (
      p.prompt.toLowerCase().includes(q) ||
      p.domain.toLowerCase().includes(q) ||
      p.antiDriftRule.toLowerCase().includes(q)
    );
  });
  return {
    total: all.length,
    matched: filtered.length,
    domains,
    items: filtered.slice(0, limit),
  };
}

function tokenizeBilingual(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s:/.-]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

/**
 * Matches the incoming user prompt against the 1,000-prompt forecast dataset and returns
 * a compact, high-signal Built-in Skills + Anti-Drift block for the agent's system prompt.
 */
export function buildBuiltinSkillsPromptSection(userMessage: string): string {
  const all = loadForecastedPrompts();
  const tokens = new Set(tokenizeBilingual(userMessage));
  const hasUrl = /https?:\/\/|www\.|\.com|\.io|\.ai/i.test(userMessage);
  const looksBrowser =
    hasUrl ||
    /(?:browser|ego|open|click|scrape|visit|website|page|افتح|تصفح|موقع|صفحة|متصفح|اضغط|ابحث في)/i.test(userMessage);

  let topMatches: ForecastedPrompt[] = [];
  if (all.length > 0 && tokens.size > 0) {
    const scored = all
      .map((item) => {
        let score = 0;
        const pTokens = tokenizeBilingual(item.prompt + " " + item.domain);
        for (const t of pTokens) {
          if (tokens.has(t)) score += 2;
        }
        if (looksBrowser && item.domain === "Browser Automation") score += 3;
        return { item, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score);
    topMatches = scored.slice(0, 2).map((x) => x.item);
  }

  const activeSkillIds = new Set<string>(["builtin-anti-drift-core"]);
  if (looksBrowser) activeSkillIds.add("builtin-ego-browser-master");
  for (const m of topMatches) activeSkillIds.add(m.builtinSkillId);

  const selectedSkills = BUILTIN_CORE_SKILLS.filter((s) => activeSkillIds.has(s.id));
  const skillBlocks = selectedSkills.map((s) => `• **${s.name}**:\n${s.playbook}`).join("\n\n");

  const matchBlock =
    topMatches.length > 0
      ? `\nMATCHED PROMPT PLAYBOOK (from 1,000 built-in scenarios):\n` +
        topMatches
          .map(
            (m) =>
              `- [${m.domain}] Recommended actions: ${m.recommendedActions.join(", ")} | Anti-drift: ${m.antiDriftRule}`
          )
          .join("\n")
      : "";

  return [
    `BUILTIN DEFAULT SKILLS (Active on every OutboxAgent across 1,000+ Marketing, Sales, Outreach, Management & Browser tasks):`,
    skillBlocks,
    matchBlock,
  ]
    .filter(Boolean)
    .join("\n");
}
