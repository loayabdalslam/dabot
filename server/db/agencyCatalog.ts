import fs from "node:fs";
import path from "node:path";
import type { AgencySkill } from "../types.js";
import { MARKETPLACE_TEMPLATES, type BotTemplate } from "./seed.js";

let cachedSkills: AgencySkill[] | null = null;

function resolveCatalogPath(): string {
  const baseDir = typeof __dirname !== "undefined" ? __dirname : process.cwd();
  const candidates = [
    path.join(process.cwd(), "server", "data", "agency-skills.json"),
    path.join(baseDir, "..", "data", "agency-skills.json"),
    path.join(baseDir, "..", "..", "server", "data", "agency-skills.json"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return candidates[0];
}

export function loadAgencySkills(): AgencySkill[] {
  if (cachedSkills) return cachedSkills;
  try {
    const filePath = resolveCatalogPath();
    if (!fs.existsSync(filePath)) {
      cachedSkills = [];
      return cachedSkills;
    }
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw);
    cachedSkills = Array.isArray(parsed) ? (parsed as AgencySkill[]) : [];
    return cachedSkills;
  } catch {
    cachedSkills = [];
    return cachedSkills;
  }
}

export function listAgencySkillsLight(): Omit<AgencySkill, "instructions">[] {
  return loadAgencySkills().map(({ instructions: _ignored, ...rest }) => rest);
}

export function getAgencySkillById(id: string): AgencySkill | undefined {
  return loadAgencySkills().find((s) => s.id === id);
}

export function getAgencySkillsByIds(ids: string[]): AgencySkill[] {
  if (!ids || ids.length === 0) return [];
  const all = loadAgencySkills();
  const map = new Map(all.map((s) => [s.id, s]));
  return ids.map((id) => map.get(id)).filter((s): s is AgencySkill => Boolean(s));
}

export interface ExtendedBotTemplate extends BotTemplate {
  emoji?: string;
  vibe?: string;
  skillIds?: string[];
}

export function getAllTemplates(): ExtendedBotTemplate[] {
  const base: ExtendedBotTemplate[] = MARKETPLACE_TEMPLATES.map((t) => ({ ...t }));
  const skills = loadAgencySkills();
  for (const s of skills) {
    base.push({
      id: s.id,
      name: s.name,
      handle: s.handle,
      title: s.vibe || s.description.slice(0, 90),
      category: s.category,
      creator: "agency-agents",
      shape: s.shape,
      color: s.color,
      description: s.description,
      naturalRules: "Ask for approval before sending external messages, spending money, deleting files, or publishing.",
      emoji: s.emoji,
      vibe: s.vibe,
      skillIds: [s.id],
    });
  }
  return base;
}

export function findTemplateOrSkillById(id: string): ExtendedBotTemplate | undefined {
  const tpl = MARKETPLACE_TEMPLATES.find((t) => t.id === id);
  if (tpl) return { ...tpl };
  const skill = getAgencySkillById(id);
  if (!skill) return undefined;
  return {
    id: skill.id,
    name: skill.name,
    handle: skill.handle,
    title: skill.vibe || skill.description.slice(0, 90),
    category: skill.category,
    creator: "agency-agents",
    shape: skill.shape,
    color: skill.color,
    description: skill.description,
    naturalRules: "Ask for approval before sending external messages, spending money, deleting files, or publishing.",
    emoji: skill.emoji,
    vibe: skill.vibe,
    skillIds: [skill.id],
  };
}
