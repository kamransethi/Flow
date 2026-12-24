/**
 * skillsLibrary.ts — types and pure rules for the Skills Library (spec 157),
 * shared by the extension host (catalog, installer) and the skills panel
 * webview. Plain JSON shapes only: every type here crosses postMessage.
 */

import type { SavedSkillFilters } from "./skillsLibraryFilters";

/** Skill categories, using the LinklyAI/best-skills taxonomy, in rail order. */
export const SKILL_CATEGORIES = [
  "AI Agents",
  "Design & Media",
  "Development",
  "Office & Efficiency",
  "Knowledge Management",
  "IT & Security",
  "Content Creation",
  "Data Analysis",
  "Life Services",
  "Business Operations",
  "Professional",
] as const;

/** Where skills with no (or an unrecognised) category are listed. */
export const UNCATEGORIZED = "Uncategorized";

export type SkillCategory =
  (typeof SKILL_CATEGORIES)[number] | typeof UNCATEGORIZED;

const CATEGORY_KEY = (value: string): string =>
  value
    .toLowerCase()
    .replace(/\s*\/\s*/g, "/")
    .replace(/\s+/g, " ")
    .replace(/-/g, " ")
    .trim();

const CATEGORY_BY_KEY = new Map<string, SkillCategory>(
  SKILL_CATEGORIES.map((category) => [CATEGORY_KEY(category), category]),
);
const SLUG_CATEGORY_ALIASES: Readonly<Record<string, SkillCategory>> = {
  "ai-agent": "AI Agents",
  "design-media": "Design & Media",
  "dev-programming": "Development",
  "office-efficiency": "Office & Efficiency",
  "knowledge-management": "Knowledge Management",
  "it-ops-security": "IT & Security",
  "content-creation": "Content Creation",
  "data-analysis": "Data Analysis",
  "life-service": "Life Services",
  "business-ops": "Business Operations",
};
// Older custom-source metadata values still map onto a sensible category.
const LEGACY_CATEGORY_ALIASES: Readonly<Record<string, SkillCategory>> = {
  "code generation": "Development",
  testing: "Development",
  "quality assurance": "Development",
  documentation: "Content Creation",
  refactoring: "Development",
  debugging: "Development",
  architecture: "Development",
  security: "IT & Security",
  "deployment/devops": "IT & Security",
  communication: "Content Creation",
  "developer tools": "Development",
};

/**
 * Map a skill's category (best-skills slug, display label or the older
 * metadata value) onto one of `SKILL_CATEGORIES`; unknown values are
 * Uncategorized.
 */
export function normalizeCategory(
  raw: unknown,
  sourceDefault?: SkillCategory,
): SkillCategory {
  if (typeof raw !== "string" || raw.trim() === "") {
    return sourceDefault ?? UNCATEGORIZED;
  }
  const slug = raw.trim().toLowerCase();
  const key = CATEGORY_KEY(raw);
  return (
    SLUG_CATEGORY_ALIASES[slug] ??
    CATEGORY_BY_KEY.get(key) ??
    LEGACY_CATEGORY_ALIASES[key] ??
    UNCATEGORIZED
  );
}

/** Review status of a catalog skill. */
export type SkillTrustTier = "certified" | "reviewed" | "none";

/** Provisional trust label from the skill's own metadata. */
export function trustTier(
  tags: readonly string[],
  lifecycle: string | null,
): SkillTrustTier {
  if (tags.includes("certified")) return "certified";
  if (tags.includes("reviewed") || lifecycle === "production")
    return "reviewed";
  return "none";
}

/** A skill folder name that can't escape its parent folder. */
export function isSafeSkillName(name: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) && !name.includes("..");
}

/** Numeric comparison of dotted versions ("v1.10.0" > "1.9"). */
export function compareVersions(a: string, b: string): number {
  const parts = (v: string): number[] =>
    v
      .replace(/^v/i, "")
      .split(".")
      .map((p) => parseInt(p, 10) || 0);
  const pa = parts(a);
  const pb = parts(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export type SkillSourceStatus =
  "ok" | "no-access" | "error" | "signed-out" | "not-found" | "empty";

/** Where a source is defined: Flow built-in or a Flow setting. */
export type SkillSourceOrigin = "built-in" | "workspace" | "user";

export interface SkillSourceInfo {
  id: string;
  label: string;
  status: SkillSourceStatus;
  count: number;
  /** Repository page, for "Request access" and links. */
  repoUrl: string;
  host: string;
  origin: SkillSourceOrigin;
  /** Only sources the user added can be removed from Flow. */
  removable: boolean;
  /** The failure text, shown as a tooltip when the status is `error`. */
  detail?: string;
}

export interface SkillReview {
  role: string;
  signedAt: string | null;
}

/** One skill in the catalog. `id` is `<sourceId>/<name>`. */
export interface CatalogSkill {
  id: string;
  sourceId: string;
  sourceLabel: string;
  name: string;
  description: string;
  category: SkillCategory;
  /** The raw `metadata.category` value, shown in the detail. */
  rawCategory: string | null;
  lifecycle: string | null;
  risk: string | null;
  audience: string | null;
  owner: string | null;
  tags: string[];
  version: string | null;
  trust: SkillTrustTier;
  needsHarness: boolean;
  /** `always_on`: the agent applies it to every task. */
  alwaysOn: boolean;
  /** `disable-model-invocation`: runs only when the user calls it. */
  userInvokedOnly: boolean;
  /** CLI the instructions need installed, when known. */
  requiresCli: string | null;
  /** Slash commands from optional metadata `triggers`. */
  triggers: string[];
  reviews: SkillReview[];
  allowedTools: string | null;
  fileCount: number;
  sizeBytes: number;
  /** Web URL of the skill folder. */
  folderUrl: string;
}

export type InstalledLocation = "workspace" | "global";
export type InstalledManager = "flow" | "flow-builtin" | "unknown";

export interface InstalledSkill {
  /** Absolute folder path; the id for Update and Remove. */
  id: string;
  name: string;
  location: InstalledLocation;
  /** Short display path, e.g. `.opencode/skills` or `~/.config/opencode/skills`. */
  folderLabel: string;
  managedBy: InstalledManager;
  skillId: string | null;
  version: string | null;
  /** Newer catalog version, when Flow added this skill and one exists. */
  updateAvailable: string | null;
}

/** Contents of `.flow-source.json`, written last into every skill Flow adds. */
export interface SkillProvenance {
  schema: 1;
  skillId: string;
  source: string;
  repo: string;
  path: string;
  ref: string;
  version: string | null;
  commit: string | null;
  installedAt: string;
}

export const PROVENANCE_FILE = ".flow-source.json";

export interface WorkspaceTarget {
  /** Workspace folder URI string. */
  uri: string;
  name: string;
  /** Display path of the skill folder, e.g. `.opencode/skills`. */
  skillFolder: string;
  harnessPresent: boolean;
}

export interface GlobalTarget {
  id: string;
  /** Display path, e.g. `~/.config/opencode/skills`. */
  label: string;
  exists: boolean;
}

export type SkillsStatus =
  "loading" | "ready" | "signed-out" | "offline" | "error";

export interface SkillsSnapshot {
  status: SkillsStatus;
  /** Why the catalog is not ready, in user words. */
  message: string | null;
  refreshing: boolean;
  /** Epoch ms of the catalog shown, or null before the first fetch. */
  fetchedAt: number | null;
  sources: SkillSourceInfo[];
  skills: CatalogSkill[];
  installed: InstalledSkill[];
  workspaceTargets: WorkspaceTarget[];
  globalTargets: GlobalTarget[];
  hubUrl: string;
  /** Filters remembered from last time (applied once by the webview). */
  savedFilters: SavedSkillFilters;
}

export interface SkillVersionInfo {
  version: string;
  ref: string;
}

export interface SkillDetail {
  skillId: string;
  /** SKILL.md without its frontmatter. */
  body: string;
  files: Array<{ path: string; size: number }>;
  /** Newest first; empty when the skill has no version tags. */
  versions: SkillVersionInfo[];
  defaultRef: string;
}

/** Age of the cached catalog in user words. */
export function ageText(fetchedAt: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - fetchedAt) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "1 day ago" : `${days} days ago`;
}
