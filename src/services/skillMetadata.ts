/**
 * skillMetadata.ts — pure parsing of a skill folder's metadata: the
 * `SKILL.md` frontmatter plus optional `metadata.json`.
 */

import * as yaml from "js-yaml";
import {
  normalizeCategory,
  trustTier,
  type CatalogSkill,
  type SkillSourceOrigin,
} from "../shared/skillsLibrary";

/** A GitHub repository folder of skills. */
export interface SkillSourceDef {
  id: string;
  label: string;
  host: string;
  owner: string;
  repo: string;
  skillsPath: string;
  /** Where the source is defined; built-in when absent. */
  origin?: SkillSourceOrigin;
  /** Branch to read; the repo's default branch when absent. */
  branch?: string;
  /** Ranking-backed source (LinklyAI/best-skills) instead of a folder repo. */
  kind?: "best-skills";
}

type Record_ = Record<string, unknown>;

const FRONTMATTER = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

/** Frontmatter object and body. Broken or missing YAML gives `{}`. */
export function parseSkillMarkdown(text: string): {
  frontmatter: Record_;
  body: string;
} {
  const match = FRONTMATTER.exec(text);
  if (!match) return { frontmatter: {}, body: text };
  const body = text
    .slice(match[0].length)
    .replace(/\r\n/g, "\n")
    .replace(/^\n+/, "");
  try {
    const parsed: unknown = yaml.load(match[1]);
    return { frontmatter: isRecord(parsed) ? parsed : {}, body };
  } catch {
    return { frontmatter: {}, body };
  }
}

/** The skill reads files from a harness folder (`core/harness/…`). */
export function needsHarness(skillMd: string, metadataJson?: string): boolean {
  const pattern = /core\/harness\//;
  return (
    pattern.test(skillMd) ||
    (metadataJson !== undefined && pattern.test(metadataJson))
  );
}

export interface CatalogSkillInput {
  source: SkillSourceDef;
  name: string;
  skillMd: string;
  metadataJson?: string;
  fileCount: number;
  sizeBytes: number;
  folderUrl: string;
}

export function buildCatalogSkill(input: CatalogSkillInput): CatalogSkill {
  const { frontmatter } = parseSkillMarkdown(input.skillMd);
  const meta = isRecord(frontmatter.metadata) ? frontmatter.metadata : {};
  const metadataJson = parseJson(input.metadataJson);
  const tags = toTags(meta.tags ?? frontmatter.tags);
  const lifecycle = lower(meta.lifecycle);
  const rawCategory = text(meta.category);

  return {
    id: `${input.source.id}/${input.name}`,
    sourceId: input.source.id,
    sourceLabel: input.source.label,
    name: input.name,
    description: text(frontmatter.description) ?? "",
    category: normalizeCategory(rawCategory ?? undefined),
    rawCategory,
    lifecycle,
    risk: lower(meta.risk_tier),
    audience: audience(meta.audience),
    owner: text(meta.owner) ?? text(frontmatter.author),
    tags,
    version: text(meta.version) ?? text(frontmatter.version),
    trust: trustTier(tags, lifecycle),
    needsHarness: needsHarness(input.skillMd, input.metadataJson),
    alwaysOn: frontmatter.always_on === true,
    userInvokedOnly: frontmatter["disable-model-invocation"] === true,
    requiresCli: null,
    triggers: toStrings(metadataJson?.triggers).filter((t) =>
      t.startsWith("/"),
    ),
    reviews: [],
    allowedTools: toolsText(frontmatter["allowed-tools"]),
    fileCount: input.fileCount,
    sizeBytes: input.sizeBytes,
    folderUrl: input.folderUrl,
  };
}

function isRecord(value: unknown): value is Record_ {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseJson(raw: string | undefined): Record_ | null {
  if (raw === undefined) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function text(value: unknown): string | null {
  if (typeof value === "number") return String(value);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function lower(value: unknown): string | null {
  return text(value)?.toLowerCase() ?? null;
}

function audience(value: unknown): string | null {
  const v = text(value);
  if (!v) return null;
  return v.toLowerCase() === "all" ? "All" : v;
}

function toStrings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === "string")
    : [];
}

function toTags(value: unknown): string[] {
  if (typeof value === "string") {
    return value
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
  }
  return toStrings(value)
    .map((t) => t.trim())
    .filter(Boolean);
}

function toolsText(value: unknown): string | null {
  if (Array.isArray(value)) return toStrings(value).join(" ") || null;
  return text(value);
}
