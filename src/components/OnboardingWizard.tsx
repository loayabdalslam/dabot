import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Cpu,
  Layers,
  MessageSquare,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Terminal,
} from "lucide-react";
import type { AgencySkill, BotTemplate, DiscoveredCli, ProviderConfig } from "../types/dabot";
import { BotMark } from "./BotMark";
import { OutboxLogo } from "./BrandLogo";
import { BrandIcon, mapProviderTypeToBrand } from "./BrandIcons";

interface OnboardingWizardProps {
  language: "en" | "ar";
  providers: ProviderConfig[];
  clis: DiscoveredCli[];
  templates: BotTemplate[];
  skills?: AgencySkill[];
  onToggleLanguage: () => void;
  onComplete: (payload: {
    userName: string;
    userEmail: string;
    language: "en" | "ar";
    companyName: string;
    industry: string;
    website: string;
    companyColor: string;
    companyDescription: string;
    starterTemplateIds: string[];
    customBot?: { name: string; title: string; description?: string; skillIds?: string[] };
    autoBuildCompany?: boolean;
    providerId: string;
    apiKey?: string;
    cliId?: string | null;
  }) => Promise<void>;
}

const COMPANY_COLORS = ["#0A0A0A", "#0F766E", "#2563EB", "#6E56CF", "#EC4899", "#EA580C"];

interface CompanyPreset {
  id: string;
  labelEn: string;
  labelAr: string;
  industry: string;
  descEn: string;
  descAr: string;
  recommendedIds: string[];
}

const COMPANY_PRESETS: CompanyPreset[] = [
  {
    id: "saas",
    labelEn: "SaaS / Tech Startup",
    labelAr: "شركة برمجيات / SaaS",
    industry: "SaaS & Software",
    descEn: "Building and growing a software product",
    descAr: "بناء وتطوير منتج برمجي وتنميته",
    recommendedIds: [
      "tpl-chief-of-staff",
      "skill-engineering-frontend-developer",
      "skill-engineering-backend-architect",
      "skill-sales-outbound-strategist",
      "skill-marketing-growth-hacker",
    ],
  },
  {
    id: "agency",
    labelEn: "Digital / Creative Agency",
    labelAr: "وكالة تسويق / برمجة",
    industry: "Digital Agency",
    descEn: "Delivering design, dev & marketing for clients",
    descAr: "تنفيذ مشاريع التصميم والبرمجة والتسويق للعملاء",
    recommendedIds: [
      "tpl-chief-of-staff",
      "skill-design-ui-designer",
      "skill-engineering-frontend-developer",
      "skill-marketing-content-creator",
      "skill-sales-deal-strategist",
    ],
  },
  {
    id: "ecommerce",
    labelEn: "E-Commerce & Brand",
    labelAr: "متجر إلكتروني / علامة تجارية",
    industry: "E-Commerce",
    descEn: "Selling products online with high-converting campaigns",
    descAr: "بيع المنتجات أونلاين وإدارة الحملات الإعلانية",
    recommendedIds: [
      "tpl-chief-of-staff",
      "skill-paid-media-auditor",
      "skill-marketing-social-media-strategist",
      "skill-support-support-responder",
      "skill-support-analytics-reporter",
    ],
  },
  {
    id: "consulting",
    labelEn: "B2B Consulting & Sales",
    labelAr: "استشارات ومبيعات B2B",
    industry: "B2B Consulting",
    descEn: "Closing high-ticket B2B deals and client delivery",
    descAr: "إغلاق صفقات الشركات وإدارة علاقات العملاء",
    recommendedIds: [
      "tpl-chief-of-staff",
      "skill-sales-outbound-strategist",
      "skill-sales-proposal-strategist",
      "skill-research-synthesist",
      "skill-finance-financial-analyst",
    ],
  },
];

export const OnboardingWizard: React.FC<OnboardingWizardProps> = ({
  language,
  providers,
  clis,
  templates,
  skills = [],
  onToggleLanguage,
  onComplete,
}) => {
  const isAr = language === "ar";
  const installedClis = clis.filter((c) => c.installed);

  const [step, setStep] = useState<1 | 2 | "building">(1);
  const [buildPhase, setBuildPhase] = useState(0);

  // Step 1: Company + Quick AI Engine
  const [userName, setUserName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [presetId, setPresetId] = useState("saas");
  const [industry, setIndustry] = useState("SaaS & Software");
  const [website, setWebsite] = useState("");
  const [companyColor, setCompanyColor] = useState("#0A0A0A");
  const [companyDescription, setCompanyDescription] = useState("");
  const [showEngineConfig, setShowEngineConfig] = useState(false);

  // Auto-pick best engine without forcing user to configure
  const [providerId, setProviderId] = useState(installedClis.length > 0 ? "asp-cli" : "local-demo");
  const [apiKey, setApiKey] = useState("");
  const [cliId, setCliId] = useState<string>(installedClis[0]?.id || "");

  // Step 2: Team Builder from agency-agents
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const firstPreset = COMPANY_PRESETS[0];
    return firstPreset.recommendedIds.filter(
      (id) => templates.some((t) => t.id === id) || skills.some((s) => s.id === id)
    );
  });
  const [skillSearch, setSkillSearch] = useState("");
  const [skillDept, setSkillDept] = useState("All");

  // Optional custom multi-skill bot inside onboarding
  const [showCustomBot, setShowCustomBot] = useState(false);
  const [customBotName, setCustomBotName] = useState("");
  const [customBotTitle, setCustomBotTitle] = useState("");
  const [customBotSkills, setCustomBotSkills] = useState<string[]>([]);

  const selectedProvider = providers.find((p) => p.id === providerId);

  const departments = useMemo(() => {
    const cats = Array.from(new Set(templates.map((t) => t.category)));
    return ["All", ...cats];
  }, [templates]);

  const filteredTemplates = useMemo(() => {
    const q = skillSearch.trim().toLowerCase();
    return templates
      .filter((t) => {
        if (skillDept !== "All" && t.category !== skillDept) return false;
        if (!q) return true;
        return (
          t.name.toLowerCase().includes(q) ||
          t.title.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q)
        );
      })
      .slice(0, 60);
  }, [templates, skillDept, skillSearch]);

  const applyPreset = (preset: CompanyPreset) => {
    setPresetId(preset.id);
    setIndustry(preset.industry);
    const valid = preset.recommendedIds.filter(
      (id) => templates.some((t) => t.id === id) || skills.some((s) => s.id === id)
    );
    if (valid.length > 0) setSelectedIds(valid);
  };

  const togglePick = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleBuildCompany = async () => {
    if (!companyName.trim() || step === "building") return;
    setStep("building");
    setBuildPhase(1);

    const timer1 = setTimeout(() => setBuildPhase(2), 450);
    const timer2 = setTimeout(() => setBuildPhase(3), 900);
    const timer3 = setTimeout(() => setBuildPhase(4), 1350);

    try {
      await new Promise((r) => setTimeout(r, 1500));
      await onComplete({
        userName: userName.trim() || "Owner",
        userEmail: "",
        language,
        companyName: companyName.trim(),
        industry: industry.trim(),
        website: website.trim(),
        companyColor,
        companyDescription: companyDescription.trim(),
        starterTemplateIds: selectedIds,
        autoBuildCompany: true,
        ...(customBotName.trim()
          ? {
              customBot: {
                name: customBotName.trim(),
                title: customBotTitle.trim() || "Multi-Skill Specialist",
                skillIds: customBotSkills,
              },
            }
          : {}),
        providerId,
        apiKey: apiKey.trim() || undefined,
        cliId: providerId === "asp-cli" ? cliId || null : null,
      });
    } catch {
      setStep(2);
    } finally {
      clearTimeout(timer1);
      clearTimeout(timer2);
      clearTimeout(timer3);
    }
  };

  const buildSteps = isAr
    ? [
        `تأسيس مساحة عمل "${companyName || "شركتك"}" والخزنة المشفرة...`,
        `تعيين ${selectedIds.length + (customBotName.trim() ? 1 : 0)} بوتات جاهزة بمهارات agency-agents...`,
        `فتح غرفة العمليات المشتركة (#غرفة-العمليات) وتنسيق الفريق...`,
        `إنشاء مهام الانطلاق الأولى وتجهيز لوحة القيادة...`,
      ]
    : [
        `Creating "${companyName || "your company"}" workspace & encrypted Vault...`,
        `Hiring ${selectedIds.length + (customBotName.trim() ? 1 : 0)} ready-to-use AI teammates with agency-agents skills...`,
        `Opening #hq-war-room group channel & syncing teammates...`,
        `Queueing kickoff tasks & preparing your Command Center...`,
      ];

  return (
    <div
      dir={isAr ? "rtl" : "ltr"}
      className="flex flex-1 items-center justify-center overflow-y-auto bg-[var(--bg-canvas)] p-4 sm:p-6"
    >
      <div className="w-full max-w-3xl rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-sm sm:p-8">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <OutboxLogo size={38} animated />
            <div>
              <div className="flex items-center gap-1.5 text-sm font-bold tracking-tight">
                <span className="outbox-gradient-text">OutboxAgents</span>
                <span className="text-[var(--text-secondary)]">(Dabot)</span>
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                {step === "building"
                  ? isAr
                    ? "نبني شركتك أمام عينيك الآن..."
                    : "Building your company right before your eyes..."
                  : isAr
                  ? `إعداد سريع · الخطوة ${step} من 2`
                  : `Zero-Friction Setup · Step ${step} of 2`}
              </div>
            </div>
          </div>

          {step !== "building" && (
            <button
              type="button"
              onClick={onToggleLanguage}
              className="rounded-full border border-[var(--border-hairline)] px-3 py-1 text-xs font-medium hover:bg-[var(--bg-subtle)]"
            >
              {isAr ? "English" : "العربية"}
            </button>
          )}
        </div>

        {/* Progress Bar */}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <div className="h-1.5 rounded-full bg-[var(--text-primary)] transition" />
          <div
            className={`h-1.5 rounded-full transition ${
              step === 2 || step === "building" ? "bg-[var(--text-primary)]" : "bg-[var(--bg-subtle)]"
            }`}
          />
        </div>

        {/* STEP 1: Company Identity & Smart Defaults */}
        {step === 1 && (
          <div className="mt-6 space-y-5">
            <div>
              <h1 className="text-xl font-bold tracking-tight">
                {isAr ? "ابنِ شركتك بالذكاء الاصطناعي في دقيقة" : "Build your AI-powered company in 60 seconds"}
              </h1>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {isAr
                  ? "لا داعي للتوهان في الإعدادات المعقدة. اكتب اسم شركتك ونوعها وسنجهز لك الفريق والغرفة والمهام تلقائياً."
                  : "Skip complex setup. Name your company and pick its focus — we'll assemble your team, war room, and kickoff tasks automatically."}
              </p>
            </div>

            {/* Company Presets */}
            <div>
              <label className="mb-2 block text-xs font-semibold text-[var(--text-secondary)]">
                {isAr ? "ما نوع شركتك؟ (نرشح لك الفريق المناسب تلقائياً)" : "What kind of company are you building?"}
              </label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {COMPANY_PRESETS.map((p) => {
                  const active = presetId === p.id;
                  return (
                    <button
                      type="button"
                      key={p.id}
                      onClick={() => applyPreset(p)}
                      className={`rounded-2xl border p-3 text-start text-xs transition ${
                        active
                          ? "border-[var(--text-primary)] bg-[var(--bg-subtle)] font-semibold"
                          : "border-[var(--border-hairline)] hover:bg-[var(--bg-canvas)]"
                      }`}
                    >
                      <div className="font-semibold">{isAr ? p.labelAr : p.labelEn}</div>
                      <div className="mt-1 line-clamp-2 text-[10.5px] font-normal text-[var(--text-secondary)]">
                        {isAr ? p.descAr : p.descEn}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Core Inputs */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  {isAr ? "اسم الشركة *" : "Company Name *"}
                </label>
                <input
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder={isAr ? "مثال: شركة أوتبوكس للتقنية" : "e.g. Outbox Studio"}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  {isAr ? "اسمك (المؤسس / المدير)" : "Your Name"}
                </label>
                <input
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                  placeholder={isAr ? "مثال: أحمد" : "e.g. Alex"}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  {isAr ? "المجال / التخصص" : "Industry / Focus"}
                </label>
                <input
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs outline-none focus:border-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  {isAr ? "لون الهوية" : "Brand Color"}
                </label>
                <div className="flex items-center gap-2 pt-1">
                  {COMPANY_COLORS.map((c) => (
                    <button
                      type="button"
                      key={c}
                      onClick={() => setCompanyColor(c)}
                      className={`h-7 w-7 rounded-full transition ${
                        companyColor === c ? "ring-2 ring-[var(--text-primary)] ring-offset-2" : ""
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Everything You Need to Know Mini-Cards */}
            <div className="grid grid-cols-1 gap-2.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 sm:grid-cols-3">
              <div className="flex items-start gap-2.5">
                <Layers className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-primary)]" />
                <div>
                  <div className="text-xs font-semibold">{isAr ? "بوتات بمهارات متعددة" : "Multi-Skill Bots"}</div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {isAr ? "أكثر من 280 مهارة جاهزة ويمكنك دمجها في أي بوت." : "280+ agency skills ready to hire or combine."}
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-primary)]" />
                <div>
                  <div className="text-xs font-semibold">{isAr ? "غرفة عمليات ومهام" : "War Room & Tasks"}</div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {isAr ? "الفريق يتناقش وينفذ المهام أمامك لحظة بلحظة." : "Teammates collaborate in channels & execute tasks."}
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <div>
                  <div className="text-xs font-semibold">{isAr ? "أمان وموافقات" : "Safe Approvals"}</div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {isAr ? "أي إرسال أو شراء أو حذف ينتظر موافقتك." : "External sends, purchases & deletes wait for your yes."}
                  </div>
                </div>
              </div>
            </div>

            {/* Collapsible AI Engine Config */}
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
              <button
                type="button"
                onClick={() => setShowEngineConfig((v) => !v)}
                className="flex w-full items-center justify-between text-xs"
              >
                <div className="flex items-center gap-2">
                  <Cpu className="h-4 w-4 text-[var(--text-secondary)]" />
                  <span className="font-medium">
                    {isAr ? "محرك الذكاء الاصطناعي:" : "AI Engine:"}{" "}
                    <strong className="text-[var(--text-primary)]">
                      {selectedProvider?.name || "OutboxAgents Engine"}
                    </strong>
                    {installedClis.length > 0 && (
                      <span className="ml-2 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-700 dark:text-emerald-300">
                        {installedClis.length} CLI {isAr ? "مكتشف" : "detected"}
                      </span>
                    )}
                  </span>
                </div>
                <span className="flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
                  {isAr ? "تخصيص" : "Customize"}
                  {showEngineConfig ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </span>
              </button>

              {showEngineConfig && (
                <div className="mt-3 space-y-3 border-t border-[var(--border-hairline)] pt-3">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {providers.slice(0, 9).map((p) => (
                      <button
                        type="button"
                        key={p.id}
                        onClick={() => setProviderId(p.id)}
                        className={`flex items-center gap-2 rounded-xl border p-2 text-left text-xs transition ${
                          providerId === p.id
                            ? "border-[var(--text-primary)] bg-[var(--bg-surface)] font-semibold"
                            : "border-[var(--border-hairline)] hover:bg-[var(--bg-surface)]"
                        }`}
                      >
                        <BrandIcon brand={mapProviderTypeToBrand(p.type)} size={18} />
                        <span className="truncate">{p.name}</span>
                      </button>
                    ))}
                  </div>

                  {providerId === "asp-cli" && installedClis.length > 0 && (
                    <div className="flex items-center gap-2 text-xs">
                      <Terminal className="h-3.5 w-3.5 shrink-0" />
                      <select
                        value={cliId}
                        onChange={(e) => setCliId(e.target.value)}
                        className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 outline-none"
                      >
                        {installedClis.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.command})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {selectedProvider &&
                    selectedProvider.type !== "local-demo" &&
                    selectedProvider.type !== "asp-cli" &&
                    selectedProvider.type !== "ollama" && (
                      <input
                        type="password"
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder={`${selectedProvider.name} API Key (${isAr ? "اختياري الآن" : "optional now"})`}
                        className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs outline-none"
                      />
                    )}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                disabled={!companyName.trim()}
                onClick={() => setStep(2)}
                className="flex items-center gap-2 rounded-full bg-[var(--text-primary)] px-6 py-2.5 text-xs font-semibold text-[var(--bg-surface)] disabled:opacity-40"
              >
                <span>{isAr ? "اختر فريق البوتات" : "Choose Your AI Team"}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: Pick Ready Bots from 280+ Agency Skills */}
        {step === 2 && (
          <div className="mt-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold tracking-tight">
                  {isAr ? `فريق ${companyName} الجاهز للعمل` : `Assemble ${companyName}'s AI Team`}
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  {isAr
                    ? `اخترنا لك فريقاً مقترحاً من مكتبة agency-agents (${templates.length} مهارة). أضف أو عدّل كما تحب.`
                    : `We pre-selected a squad from ${templates.length} ready agency-agents skills. Toggle any or add a multi-skill bot.`}
                </p>
              </div>
              <span className="rounded-full bg-[var(--text-primary)] px-3 py-1 text-xs font-semibold text-[var(--bg-surface)]">
                {selectedIds.length + (customBotName.trim() ? 1 : 0)} {isAr ? "بوتات مختارة" : "selected"}
              </span>
            </div>

            {/* Search & Department Filter */}
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <input
                  value={skillSearch}
                  onChange={(e) => setSkillSearch(e.target.value)}
                  placeholder={isAr ? "ابحث في 280+ بوت ومهارة (مبيعات، برمجة، تصميم...)" : "Search 280+ ready bots & skills..."}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-2 pr-3 pl-9 text-xs outline-none focus:border-[var(--text-primary)]"
                />
              </div>
              <select
                value={skillDept}
                onChange={(e) => setSkillDept(e.target.value)}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs outline-none"
              >
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d === "All" ? (isAr ? "كل الأقسام" : "All Departments") : d}
                  </option>
                ))}
              </select>
            </div>

            {/* Grid of Ready Bots */}
            <div className="grid max-h-64 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
              {filteredTemplates.map((tpl) => {
                const picked = selectedIds.includes(tpl.id);
                return (
                  <button
                    type="button"
                    key={tpl.id}
                    onClick={() => togglePick(tpl.id)}
                    className={`flex items-center gap-2.5 rounded-2xl border p-2.5 text-start text-xs transition ${
                      picked
                        ? "border-[var(--text-primary)] bg-[var(--bg-subtle)]"
                        : "border-[var(--border-hairline)] hover:bg-[var(--bg-canvas)]"
                    }`}
                  >
                    <BotMark shape={tpl.shape} color={tpl.color} size={34} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 font-semibold">
                        {tpl.emoji && <span>{tpl.emoji}</span>}
                        <span className="truncate">{tpl.name}</span>
                      </div>
                      <div className="truncate text-[10.5px] text-[var(--text-secondary)]">
                        {tpl.category} · {tpl.title}
                      </div>
                    </div>
                    {picked && <Check className="h-4 w-4 shrink-0 text-emerald-600" />}
                  </button>
                );
              })}
            </div>

            {/* Optional Custom Multi-Skill Bot */}
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
              <button
                type="button"
                onClick={() => setShowCustomBot((v) => !v)}
                className="flex w-full items-center justify-between text-xs font-semibold"
              >
                <span className="flex items-center gap-1.5">
                  <Plus className="h-3.5 w-3.5" />
                  {isAr ? "أضف بوت مخصص بأكثر من مهارة (اختياري)" : "Add a Custom Multi-Skill Bot (optional)"}
                </span>
                {showCustomBot ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>

              {showCustomBot && (
                <div className="mt-3 space-y-2 border-t border-[var(--border-hairline)] pt-3">
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={customBotName}
                      onChange={(e) => setCustomBotName(e.target.value)}
                      placeholder={isAr ? "اسم البوت (مثال: سوبر جروث)" : "Bot Name (e.g. Super Growth)"}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs outline-none"
                    />
                    <input
                      value={customBotTitle}
                      onChange={(e) => setCustomBotTitle(e.target.value)}
                      placeholder={isAr ? "المسمى الوظيفي" : "Role / Title"}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs outline-none"
                    />
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {isAr ? "اختر مهارات لدمجها في هذا البوت:" : "Pick skills to combine into this bot:"}
                  </div>
                  <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
                    {skills.slice(0, 30).map((s) => {
                      const active = customBotSkills.includes(s.id);
                      return (
                        <button
                          type="button"
                          key={s.id}
                          onClick={() =>
                            setCustomBotSkills((prev) =>
                              active ? prev.filter((x) => x !== s.id) : [...prev, s.id]
                            )
                          }
                          className={`rounded-full border px-2.5 py-1 text-[10.5px] transition ${
                            active
                              ? "border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--bg-surface)]"
                              : "border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                          }`}
                        >
                          {s.emoji} {s.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between border-t border-[var(--border-hairline)] pt-4">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="rounded-full border border-[var(--border-hairline)] px-4 py-2 text-xs font-medium hover:bg-[var(--bg-subtle)]"
              >
                {isAr ? "السابق" : "Back"}
              </button>
              <button
                type="button"
                onClick={() => void handleBuildCompany()}
                className="flex items-center gap-2 rounded-full bg-[var(--text-primary)] px-6 py-2.5 text-xs font-semibold text-[var(--bg-surface)] transition hover:opacity-90"
              >
                <Building2 className="h-3.5 w-3.5" />
                <span>{isAr ? "ابنِ شركتي الآن" : "Build My Company Now"}</span>
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Live Animated Build */}
        {step === "building" && (
          <div className="mt-8 space-y-5 py-6">
            <div className="flex flex-col items-center text-center">
              <div
                className="flex h-14 w-14 animate-pulse items-center justify-center rounded-2xl text-white shadow-lg"
                style={{ backgroundColor: companyColor }}
              >
                <Building2 className="h-7 w-7" />
              </div>
              <h2 className="mt-4 text-xl font-bold">
                {isAr ? `جاري تأسيس ${companyName}...` : `Building ${companyName}...`}
              </h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {isAr ? "نجهز فريقك، غرفة العمليات، ومهام الانطلاق" : "Assembling your team, war room, and kickoff tasks"}
              </p>
            </div>

            <div className="mx-auto max-w-md space-y-2.5">
              {buildSteps.map((label, idx) => {
                const done = buildPhase > idx + 1;
                const active = buildPhase === idx + 1;
                return (
                  <div
                    key={idx}
                    className={`flex items-center gap-3 rounded-2xl border px-4 py-3 text-xs transition ${
                      done
                        ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300"
                        : active
                        ? "border-[var(--text-primary)] bg-[var(--bg-subtle)] font-semibold"
                        : "border-[var(--border-hairline)] opacity-45"
                    }`}
                  >
                    <div
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] ${
                        done
                          ? "bg-emerald-600 text-white"
                          : active
                          ? "bg-[var(--text-primary)] text-[var(--bg-surface)]"
                          : "bg-[var(--bg-subtle)]"
                      }`}
                    >
                      {done ? <Check className="h-3 w-3" /> : idx + 1}
                    </div>
                    <span>{label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
