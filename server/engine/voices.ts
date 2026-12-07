import type { DabotDatabase } from "../db/database.js";
import type { Bot } from "../types.js";

/**
 * Voice settings per bot.
 *
 * English (tiny-voca-english): 8 built-in voices in four speaking styles. Each bot gets its own voice.
 * Arabic  (tiny-voca-arabic): the model has ONE voice, so bots are told apart with pitch (semitones), speed
 * and intonation range. Both models are fixed-accent: American English and Modern Standard Arabic.
 */
export interface VoiceProfile {
  /** One of a000 am6 nf2 nm2 sf1 sm3 pf4 pm2 */
  enVoice: string;
  enSpeed: number;
  enPitch: number;
  enRange: number;
  arSpeed: number;
  arPitch: number;
  arRange: number;
}

export const EN_VOICES = [
  { id: "a000", style: "Assistant", gender: "female", label: "Assistant · female" },
  { id: "am6", style: "Assistant", gender: "male", label: "Assistant · male" },
  { id: "nf2", style: "News", gender: "female", label: "News · female" },
  { id: "nm2", style: "News", gender: "male", label: "News · male" },
  { id: "sf1", style: "Story", gender: "female", label: "Story · female" },
  { id: "sm3", style: "Story", gender: "male", label: "Story · male" },
  { id: "pf4", style: "Promo", gender: "female", label: "Promo · female" },
  { id: "pm2", style: "Promo", gender: "male", label: "Promo · male" },
];

const BY_HANDLE: Record<string, VoiceProfile> = {
  "chief-of-staff": { enVoice: "am6", enSpeed: 1.0, enPitch: 0, enRange: 1.0, arSpeed: 1.0, arPitch: -1.5, arRange: 1.0 },
  "sales-outbound": { enVoice: "pm2", enSpeed: 1.05, enPitch: 0, enRange: 1.1, arSpeed: 1.08, arPitch: -3.0, arRange: 1.25 },
  "support-bot": { enVoice: "a000", enSpeed: 0.98, enPitch: 0, enRange: 1.0, arSpeed: 0.97, arPitch: 2.5, arRange: 1.0 },
  "talent-scout": { enVoice: "sf1", enSpeed: 1.0, enPitch: 0, enRange: 1.0, arSpeed: 1.0, arPitch: 4.0, arRange: 1.15 },
  "paid-media": { enVoice: "pf4", enSpeed: 1.04, enPitch: 0, enRange: 1.0, arSpeed: 1.05, arPitch: 1.2, arRange: 1.3 },
  "expense-manager": { enVoice: "nm2", enSpeed: 0.97, enPitch: 0, enRange: 0.9, arSpeed: 0.93, arPitch: -4.5, arRange: 0.85 },
  "bug-repro": { enVoice: "sm3", enSpeed: 1.0, enPitch: 0, enRange: 1.0, arSpeed: 1.0, arPitch: -2.2, arRange: 1.0 },
  researchy: { enVoice: "nf2", enSpeed: 1.0, enPitch: 0, enRange: 1.0, arSpeed: 1.02, arPitch: 3.2, arRange: 0.9 },
};

const AR_SPOKEN: Record<string, string> = {
  "chief-of-staff": "رئيس الأركان",
  "sales-outbound": "مسؤول المبيعات",
  "support-bot": "مساعد الدعم",
  "talent-scout": "باحث المواهب",
  "paid-media": "مسؤول الإعلانات",
  "expense-manager": "مدير المصروفات",
  "bug-repro": "مختبر الأخطاء",
  researchy: "الباحث",
};

const KEY = "voice.profiles";

export class VoiceDirectory {
  constructor(private db: DabotDatabase) {}

  private all(): Record<string, VoiceProfile> {
    return this.db.getKv<Record<string, VoiceProfile>>(KEY, {});
  }

  /** Stable profile for a bot: saved one, else the preset for its handle, else the next unused voice. */
  get(bot: Bot): VoiceProfile {
    const saved = this.all();
    if (saved[bot.id]) return saved[bot.id];
    const preset = BY_HANDLE[bot.handle];
    let profile: VoiceProfile;
    if (preset) {
      profile = { ...preset };
    } else {
      const used = new Set(Object.values(saved).map((p) => p.enVoice));
      const free = EN_VOICES.find((v) => !used.has(v.id)) || EN_VOICES[Object.keys(saved).length % EN_VOICES.length];
      const n = Object.keys(saved).length;
      const offsets = [0, -2.6, 2.6, -1.2, 1.4, -3.6, 3.6, 0.7];
      profile = {
        enVoice: free.id,
        enSpeed: 1,
        enPitch: 0,
        enRange: 1,
        arSpeed: 1,
        arPitch: offsets[n % offsets.length],
        arRange: 1,
      };
    }
    saved[bot.id] = profile;
    this.db.setKv(KEY, saved);
    return profile;
  }

  set(bot: Bot, patch: Partial<VoiceProfile>): VoiceProfile {
    const cur = this.get(bot);
    const next: VoiceProfile = {
      enVoice: EN_VOICES.some((v) => v.id === patch.enVoice) ? (patch.enVoice as string) : cur.enVoice,
      enSpeed: clamp(patch.enSpeed ?? cur.enSpeed, 0.6, 1.6),
      enPitch: clamp(patch.enPitch ?? cur.enPitch, -6, 6),
      enRange: clamp(patch.enRange ?? cur.enRange, 0.2, 2),
      arSpeed: clamp(patch.arSpeed ?? cur.arSpeed, 0.6, 1.6),
      arPitch: clamp(patch.arPitch ?? cur.arPitch, -6, 6),
      arRange: clamp(patch.arRange ?? cur.arRange, 0.2, 2),
    };
    const saved = this.all();
    saved[bot.id] = next;
    this.db.setKv(KEY, saved);
    return next;
  }

  /** The Arabic model only reads Arabic script, so Latin bot names need a spoken Arabic form. */
  spokenName(bot: Bot, lang: "en" | "ar"): string {
    if (lang === "en") return bot.name;
    if (/[؀-ۿ]/.test(bot.name)) return bot.name;
    return AR_SPOKEN[bot.handle] || "زميلنا الذكي";
  }
}

function clamp(n: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo));
}
