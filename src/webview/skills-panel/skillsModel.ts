/**
 * skillsModel.ts — pure rules for the Skills Library panel (spec 157):
 * filtering, search, rail counts, sort order, badge labels and copy.
 * No DOM, no React, so every rule is unit-tested in Jest.
 */

import {
  ageText,
  SKILL_CATEGORIES,
  UNCATEGORIZED,
  type CatalogSkill,
  type GlobalTarget,
  type InstalledSkill,
  type SkillCategory,
  type SkillsSnapshot,
  type SkillTrustTier,
} from "../../shared/skillsLibrary";

/** Filter value that means "no filter". */
export const ANY = "";
/** Filter value for skills that have no value for the field. */
export const NOT_SET = "__not-set__";
/** Rail value for "All skills". */
export const ALL_CATEGORIES = "";

export interface SkillFilters {
  query: string;
  source: string;
  lifecycle: string;
  risk: string;
  audience: string;
  installedOnly: boolean;
}

export const EMPTY_FILTERS: SkillFilters = {
  query: "",
  source: ANY,
  lifecycle: ANY,
  risk: ANY,
  audience: ANY,
  installedOnly: false,
};

export function hasActiveFilters(
  filters: SkillFilters,
  category: string = ALL_CATEGORIES,
): boolean {
  return (
    category !== ALL_CATEGORIES ||
    filters.query.trim() !== "" ||
    filters.source !== ANY ||
    filters.lifecycle !== ANY ||
    filters.risk !== ANY ||
    filters.audience !== ANY ||
    filters.installedOnly
  );
}

/**
 * Remembered values that no longer match anything (a removed source, a value
 * no skill has) read as All/Any for this session; the stored value stays.
 * Until the catalog has skills nothing is judged stale.
 */
export function effectiveFilters(
  saved: SkillFilters,
  category: string,
  snapshot: Pick<SkillsSnapshot, "sources" | "skills"> | null,
): { filters: SkillFilters; category: string } {
  if (!snapshot || snapshot.skills.length === 0) {
    return { filters: saved, category };
  }
  const { sources, skills } = snapshot;
  const has = (get: (s: CatalogSkill) => string | null, v: string): boolean =>
    v === ANY || skills.some((s) => matchesValue(get(s), v));
  return {
    filters: {
      ...saved,
      source:
        saved.source === ANY || sources.some((s) => s.id === saved.source)
          ? saved.source
          : ANY,
      lifecycle: has((s) => s.lifecycle, saved.lifecycle)
        ? saved.lifecycle
        : ANY,
      risk: has((s) => s.risk, saved.risk) ? saved.risk : ANY,
      audience: has((s) => s.audience, saved.audience) ? saved.audience : ANY,
    },
    category:
      category === ALL_CATEGORIES || skills.some((s) => s.category === category)
        ? category
        : ALL_CATEGORIES,
  };
}

/** Every word of the query appears in the name, description or a tag. */
export function matchesQuery(skill: CatalogSkill, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = [skill.name, skill.description, ...skill.tags]
    .join(" ")
    .toLowerCase();
  return words.every((word) => haystack.includes(word));
}

function matchesValue(value: string | null, filter: string): boolean {
  if (filter === ANY) return true;
  if (filter === NOT_SET) return value === null || value === "";
  return (value ?? "").toLowerCase() === filter.toLowerCase();
}

/** Installed copies of a catalog skill. */
export function installedFor(
  skill: CatalogSkill,
  installed: readonly InstalledSkill[],
): InstalledSkill[] {
  return installed.filter(
    (item) =>
      item.skillId === skill.id ||
      (item.skillId === null && item.name === skill.name),
  );
}

/** The skills that pass every filter; the category is applied separately. */
export function filterSkills(
  skills: readonly CatalogSkill[],
  filters: SkillFilters,
  installed: readonly InstalledSkill[],
): CatalogSkill[] {
  return skills.filter(
    (skill) =>
      matchesQuery(skill, filters.query) &&
      (filters.source === ANY || skill.sourceId === filters.source) &&
      matchesValue(skill.lifecycle, filters.lifecycle) &&
      matchesValue(skill.risk, filters.risk) &&
      matchesValue(skill.audience, filters.audience) &&
      (!filters.installedOnly || installedFor(skill, installed).length > 0),
  );
}

export interface CategoryCount {
  category: SkillCategory;
  count: number;
}

/**
 * One row per skill category plus Uncategorized, sorted by count (most
 * first, ties in category order); Uncategorized always last. Zero counts
 * stay so the rail can dim them.
 */
export function categoryCounts(
  skills: readonly CatalogSkill[],
): CategoryCount[] {
  const counts = new Map<SkillCategory, number>();
  for (const skill of skills) {
    counts.set(skill.category, (counts.get(skill.category) ?? 0) + 1);
  }
  const rows = SKILL_CATEGORIES.map((category, order) => ({
    category: category as SkillCategory,
    count: counts.get(category) ?? 0,
    order,
  }));
  rows.sort((a, b) => b.count - a.count || a.order - b.order);
  return [
    ...rows.map(({ category, count }) => ({ category, count })),
    { category: UNCATEGORIZED, count: counts.get(UNCATEGORIZED) ?? 0 },
  ];
}

export function inCategory(
  skills: readonly CatalogSkill[],
  category: string,
): CatalogSkill[] {
  if (category === ALL_CATEGORIES) return [...skills];
  return skills.filter((skill) => skill.category === category);
}

/** "Production first": production, then the rest, each by name. */
export function sortProductionFirst(
  skills: readonly CatalogSkill[],
): CatalogSkill[] {
  const rank = (skill: CatalogSkill): number =>
    skill.lifecycle === "production" ? 0 : 1;
  return [...skills].sort(
    (a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name),
  );
}

export { ageText };

/** Header line: "{n} skills from {m} sources · updated {age}". */
export function freshnessText(snapshot: SkillsSnapshot, now: number): string {
  const total = snapshot.sources.length;
  const ok = snapshot.sources.filter((s) => s.status === "ok").length;
  const sources =
    ok === total
      ? `${total} ${total === 1 ? "source" : "sources"}`
      : `${ok} of ${total} sources`;
  const count = snapshot.skills.length;
  const base = `${count} ${count === 1 ? "skill" : "skills"} from ${sources}`;
  if (snapshot.fetchedAt === null) return base;
  const verb = snapshot.status === "offline" ? "cached" : "updated";
  return `${base} · ${verb} ${ageText(snapshot.fetchedAt, now)}`;
}

export function skillCountText(count: number): string {
  return `${count} ${count === 1 ? "skill" : "skills"}`;
}

/** The Installed view's intro line: "3 installed · 1 update". */
export function installedSummaryText(
  installed: readonly InstalledSkill[],
): string {
  const updates = installed.filter((i) => i.updateAvailable).length;
  return `${installed.length} installed · ${updates} ${updates === 1 ? "update" : "updates"}`;
}

const capitalise = (value: string): string =>
  value.charAt(0).toUpperCase() + value.slice(1);

export function lifecycleLabel(lifecycle: string | null): string {
  return lifecycle ? capitalise(lifecycle) : "No lifecycle";
}

export function riskLabel(risk: string | null): string {
  return risk ? `${capitalise(risk)} risk` : "Risk not set";
}

export function isHighRisk(risk: string | null): boolean {
  return risk === "high" || risk === "critical";
}

export function trustLabel(trust: SkillTrustTier): string {
  if (trust === "certified") return "Certified";
  if (trust === "reviewed") return "Reviewed, not certified";
  return "Not reviewed";
}

/** Add dialog trust line: tier · lifecycle · owner. */
export function trustLine(skill: CatalogSkill): string {
  return [
    trustLabel(skill.trust),
    skill.lifecycle ?? "no lifecycle",
    skill.owner ? `owner ${skill.owner}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** How the agent picks the skill up: always, on request, or by description. */
export function invocationLabel(skill: CatalogSkill): string {
  if (skill.alwaysOn) return "Always on, for every task";
  if (skill.userInvokedOnly) return `Only when you call it (/${skill.name})`;
  return "Agent decides from the description";
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function fileCountText(count: number): string {
  return `${count} ${count === 1 ? "file" : "files"}`;
}

/** Global folders ticked by default: those that exist, except Copilot's. */
export function defaultGlobalSelection(
  targets: readonly GlobalTarget[],
): string[] {
  return targets.filter((t) => t.exists).map((t) => t.id);
}

export interface FilterOption {
  value: string;
  label: string;
}

/** Distinct values of a field for a filter dropdown, plus "not set". */
export function valueOptions(
  skills: readonly CatalogSkill[],
  pick: (skill: CatalogSkill) => string | null,
  notSetLabel: string,
  format: (value: string) => string = capitalise,
): FilterOption[] {
  const values = new Set<string>();
  let missing = false;
  for (const skill of skills) {
    const value = pick(skill);
    if (value) values.add(value);
    else missing = true;
  }
  const options = [...values]
    .sort((a, b) => a.localeCompare(b))
    .map((value) => ({ value, label: format(value) }));
  return missing
    ? [...options, { value: NOT_SET, label: notSetLabel }]
    : options;
}

export interface CardBadgeFacts {
  needsHarness: boolean;
  installedWhere: string | null;
  updateAvailable: string | null;
  /** "acme/agent-skills · github.com" for a source the user added. */
  customSource?: string | null;
}

/** Badge facts for a card or detail, from the snapshot. */
export function badgeFacts(
  skill: CatalogSkill,
  snapshot: Pick<SkillsSnapshot, "installed" | "workspaceTargets"> &
    Partial<Pick<SkillsSnapshot, "sources">>,
): CardBadgeFacts {
  const source = snapshot.sources?.find((s) => s.id === skill.sourceId);
  const copies = installedFor(skill, snapshot.installed);
  const first = snapshot.workspaceTargets[0];
  const where = copies.some((c) => c.location === "workspace")
    ? "Workspace"
    : copies.length > 0
      ? "Global"
      : null;
  return {
    needsHarness: skill.needsHarness && !!first && !first.harnessPresent,
    installedWhere: where,
    updateAvailable:
      copies.find((c) => c.updateAvailable)?.updateAvailable ?? null,
    customSource: source?.removable ? `${source.label} · ${source.host}` : null,
  };
}

/** Screen-reader name of a card: name, then its badges in words. */
export function cardAriaLabel(
  skill: CatalogSkill,
  facts: CardBadgeFacts,
): string {
  const parts = [
    skill.name,
    skill.sourceLabel,
    lifecycleLabel(skill.lifecycle),
    riskLabel(skill.risk).toLowerCase(),
  ];
  if (skill.trust === "certified") parts.push("certified");
  if (facts.needsHarness) parts.push("needs harness");
  if (skill.alwaysOn) parts.push("always on");
  if (skill.requiresCli) parts.push(`needs ${skill.requiresCli}`);
  if (facts.installedWhere) {
    parts.push(`added to ${facts.installedWhere.toLowerCase()}`);
  }
  if (facts.updateAvailable)
    parts.push(`update ${facts.updateAvailable} available`);
  return parts.join(", ");
}

/** Only https links leave the webview. */
export function isOpenableUrl(url: string): boolean {
  return /^https:\/\//i.test(url);
}

let requestCounter = 0;
export function nextRequestId(): string {
  requestCounter += 1;
  return `skills-${Date.now().toString(36)}-${requestCounter}`;
}
