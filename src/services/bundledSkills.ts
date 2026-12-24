/**
 * Author: Flux Software
 *
 * Licensed under the GNU Affero General Public License v3.0 (AGPL-3.0). See LICENSE file in the project root for details.
 */

/**
 * The bundled agent skill catalog (spec 159, ADR 0018).
 *
 * Skills Flow offers to write into a repository live in `skills/<name>/` at
 * the repo root (`SKILL.md`, optional extra files, `flow-skill.json`), are
 * copied to `dist/skills/` by `scripts/copy-skills-to-dist.js`, and are read
 * here at runtime. This module validates them, renders what a repository
 * receives (generated-by marker, content hash, product-name placeholders,
 * no generated-block markers) and classifies an installed copy as missing,
 * outdated, current or user-owned (spec 120 rules).
 *
 * Node built-ins only; no `vscode`, so the generator script can bundle it.
 */

import { createHash } from "crypto";
import * as fs from "fs/promises";
import * as path from "path";
import { PRODUCT } from "../shared/productIdentity";
import { stripSectionMarkers } from "./markdownSyntax/skillSections";

export const SKILL_FILE_NAME = "SKILL.md";
export const SKILL_MANIFEST_FILE = "flow-skill.json";
export const GENERATED_BY = "flow-editor";

export type SkillState = "missing" | "outdated" | "current" | "user-owned";

/** A file of a skill other than `SKILL.md`, path relative to the skill folder with `/`. */
export interface SkillFile {
  path: string;
  content: string;
}

export interface BundledSkill {
  /** Folder name and frontmatter `name`, e.g. `flow-markdown`. */
  name: string;
  description: string;
  /** Sentence-case name for messages, e.g. "Markdown skill". */
  label: string;
  /** Lowercase file extensions (with dot) the Writing surfaces recommend it for. */
  recommendFor: readonly string[];
  /** Lower first: tie-break between recommendations and quick-pick order. */
  order: number;
  /** Source frontmatter lines other than the `metadata:` block, rendered. */
  frontmatterLines: readonly string[];
  /** Source `metadata:` entries (indented lines), rendered. */
  metadataLines: readonly string[];
  /** Rendered body: everything after the frontmatter. */
  body: string;
  /** Rendered extra files, sorted by path. */
  files: readonly SkillFile[];
  /** Content hash of `body` and `files`. */
  hash: string;
}

const DEFAULT_ORDER = 100;
const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PLACEHOLDER_RE = /\{\{\s*([a-zA-Z.]+)\s*\}\}/g;
const PLACEHOLDERS: Readonly<Record<string, string>> = {
  "product.name": PRODUCT.name,
  "product.shortName": PRODUCT.shortName,
};
const GENERATED_BY_RE = new RegExp(
  `^\\s*generated-by:\\s*["']?${GENERATED_BY}["']?\\s*$`,
  "m",
);
const CONTENT_HASH_RE = /^\s*content-hash:\s*["']?([0-9a-f]+)["']?\s*$/m;
const OWN_METADATA_KEYS = /^\s+(generated-by|content-hash|extension-version):/;

/** `dist/skills/` beside `dist/extension.js`. */
export function getBundledSkillsDir(extensionPath: string): string {
  return path.join(extensionPath, "dist", "skills");
}

function normalizeEol(text: string): string {
  return text.replace(/\r\n/g, "\n");
}

/** Splits a skill file into frontmatter text and body (after the blank line). */
export function splitSkill(text: string): {
  frontmatter: string;
  body: string;
} {
  const normalized = normalizeEol(text);
  const match = /^---\n([\s\S]*?)\n---\n\n?/.exec(normalized);
  if (!match) return { frontmatter: "", body: normalized };
  return { frontmatter: match[1], body: normalized.slice(match[0].length) };
}

/** Substitutes `{{product.name}}` and friends; throws on an unknown placeholder. */
export function renderPlaceholders(text: string): string {
  return text.replace(PLACEHOLDER_RE, (whole, key: string) => {
    const value = PLACEHOLDERS[key];
    if (value === undefined) throw new Error(`Unknown placeholder ${whole}`);
    return value;
  });
}

/**
 * First 12 hex chars of SHA-256 over the body and, when there are any, each
 * extra file's path and content. A single-file skill hashes its body only,
 * matching spec 120 installs.
 */
export function hashSkill(
  body: string,
  files: readonly SkillFile[] = [],
): string {
  const hash = createHash("sha256").update(normalizeEol(body), "utf8");
  for (const file of [...files].sort((a, b) => a.path.localeCompare(b.path))) {
    hash.update(`\0${file.path}\0`, "utf8");
    hash.update(normalizeEol(file.content), "utf8");
  }
  return hash.digest("hex").slice(0, 12);
}

interface SkillManifest {
  label: string;
  recommendFor: string[];
  order: number;
}

function parseManifest(text: string): SkillManifest {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (err) {
    throw new Error(
      `${SKILL_MANIFEST_FILE} is not valid JSON (${String(err)})`,
      { cause: err },
    );
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error(`${SKILL_MANIFEST_FILE} must be an object`);
  }
  const record = raw as Record<string, unknown>;
  const { label, recommendFor = [], order = DEFAULT_ORDER } = record;
  if (typeof label !== "string" || label.trim() === "") {
    throw new Error(
      `${SKILL_MANIFEST_FILE}: "label" must be a non-empty string`,
    );
  }
  if (
    !Array.isArray(recommendFor) ||
    !recommendFor.every(
      (ext): ext is string =>
        typeof ext === "string" && /^\.[a-z0-9]+$/.test(ext),
    )
  ) {
    throw new Error(
      `${SKILL_MANIFEST_FILE}: "recommendFor" must list lowercase extensions such as ".md"`,
    );
  }
  if (typeof order !== "number" || !Number.isFinite(order)) {
    throw new Error(`${SKILL_MANIFEST_FILE}: "order" must be a number`);
  }
  const known = new Set(["label", "recommendFor", "order"]);
  const unknown = Object.keys(record).filter((key) => !known.has(key));
  if (unknown.length > 0) {
    throw new Error(
      `${SKILL_MANIFEST_FILE}: unknown field(s) ${unknown.join(", ")}`,
    );
  }
  return { label, recommendFor, order };
}

function scalar(lines: readonly string[], key: string): string | undefined {
  const prefix = `${key}:`;
  const line = lines.find((l) => l.startsWith(prefix));
  return line?.slice(prefix.length).trim();
}

/**
 * Validates and renders one skill from its folder's files (`SKILL.md`,
 * `flow-skill.json` and any extras, keyed by `/`-separated relative path).
 * Throws an Error naming the problem.
 */
export function parseBundledSkill(
  folderName: string,
  sourceFiles: ReadonlyMap<string, string>,
): BundledSkill {
  const skillText = sourceFiles.get(SKILL_FILE_NAME);
  if (skillText === undefined) throw new Error(`${SKILL_FILE_NAME} is missing`);
  const manifestText = sourceFiles.get(SKILL_MANIFEST_FILE);
  if (manifestText === undefined) {
    throw new Error(`${SKILL_MANIFEST_FILE} is missing`);
  }
  const manifest = parseManifest(manifestText);

  const { frontmatter, body } = splitSkill(skillText);
  if (frontmatter === "") {
    throw new Error(`${SKILL_FILE_NAME} has no frontmatter`);
  }
  const lines = renderPlaceholders(frontmatter).split("\n");
  const metadataStart = lines.findIndex((l) => l === "metadata:");
  let frontmatterLines = lines;
  let metadataLines: string[] = [];
  if (metadataStart >= 0) {
    let end = metadataStart + 1;
    while (end < lines.length && /^\s+\S/.test(lines[end])) end++;
    metadataLines = lines.slice(metadataStart + 1, end);
    frontmatterLines = [...lines.slice(0, metadataStart), ...lines.slice(end)];
  }
  if (metadataLines.some((l) => OWN_METADATA_KEYS.test(l))) {
    throw new Error(
      `${SKILL_FILE_NAME}: generated-by, content-hash and extension-version are added at install; remove them from the source`,
    );
  }

  const name = scalar(frontmatterLines, "name");
  if (name !== folderName) {
    throw new Error(
      `frontmatter name "${name ?? ""}" must match the folder name`,
    );
  }
  if (!NAME_RE.test(name) || name.length > 64) {
    throw new Error(
      `name "${name}" must be lowercase letters, digits and single hyphens (max 64)`,
    );
  }
  const description = scalar(frontmatterLines, "description") ?? "";
  if (description.length === 0 || description.length > 1024) {
    throw new Error("description must be 1 to 1024 characters");
  }
  // A plain YAML scalar may not contain ": " or " #".
  if (/: | #/.test(description)) {
    throw new Error(
      'description may not contain ": " or " #" (plain YAML scalar)',
    );
  }

  const files: SkillFile[] = [];
  for (const [filePath, content] of sourceFiles) {
    if (filePath === SKILL_FILE_NAME || filePath === SKILL_MANIFEST_FILE)
      continue;
    files.push({
      path: filePath,
      content: renderPlaceholders(normalizeEol(content)),
    });
  }
  files.sort((a, b) => a.path.localeCompare(b.path));
  const renderedBody = renderPlaceholders(stripSectionMarkers(body));

  return {
    name,
    description,
    label: manifest.label,
    recommendFor: manifest.recommendFor,
    order: manifest.order,
    frontmatterLines,
    metadataLines,
    body: renderedBody,
    files,
    hash: hashSkill(renderedBody, files),
  };
}

/** The `SKILL.md` a repository receives. */
export function renderSkillFile(
  skill: BundledSkill,
  extensionVersion: string,
): string {
  const frontmatter = [
    "---",
    ...skill.frontmatterLines,
    "metadata:",
    ...skill.metadataLines,
    `  generated-by: ${GENERATED_BY}`,
    `  content-hash: ${skill.hash}`,
    `  extension-version: ${JSON.stringify(extensionVersion)}`,
    "---",
  ].join("\n");
  return `${frontmatter}\n\n${skill.body}`;
}

/** Every file a repository receives, `SKILL.md` first. */
export function renderSkillFiles(
  skill: BundledSkill,
  extensionVersion: string,
): SkillFile[] {
  return [
    {
      path: SKILL_FILE_NAME,
      content: renderSkillFile(skill, extensionVersion),
    },
    ...skill.files,
  ];
}

/**
 * Missing, user-owned (no generated-by marker), current (stored hash and the
 * installed files both match the bundled skill) or outdated. `readFile`
 * takes a path relative to the installed skill folder.
 */
export async function classifyInstalledSkill(
  skill: BundledSkill,
  readFile: (relativePath: string) => Promise<string | undefined>,
): Promise<SkillState> {
  const existing = await readFile(SKILL_FILE_NAME);
  if (existing === undefined) return "missing";
  const { frontmatter, body } = splitSkill(existing);
  if (!GENERATED_BY_RE.test(frontmatter)) return "user-owned";
  if (CONTENT_HASH_RE.exec(frontmatter)?.[1] !== skill.hash) return "outdated";
  const installed: SkillFile[] = [];
  for (const file of skill.files) {
    installed.push({
      path: file.path,
      content: (await readFile(file.path)) ?? "",
    });
  }
  return hashSkill(body, installed) === skill.hash ? "current" : "outdated";
}

/** The skill recommended for a file path, lowest `order` first. */
export function recommendedSkill(
  skills: readonly BundledSkill[],
  filePath: string,
): BundledSkill | undefined {
  const ext = path.posix.extname(filePath).toLowerCase();
  if (ext === "") return undefined;
  return sortSkills(skills).find((s) => s.recommendFor.includes(ext));
}

/** Skills by `order`, then name. */
export function sortSkills(skills: readonly BundledSkill[]): BundledSkill[] {
  return [...skills].sort(
    (a, b) => a.order - b.order || a.name.localeCompare(b.name),
  );
}

async function readTree(
  root: string,
  dir = "",
  out = new Map<string, string>(),
): Promise<Map<string, string>> {
  const entries = await fs.readdir(path.join(root, dir), {
    withFileTypes: true,
  });
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const rel = dir ? `${dir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) await readTree(root, rel, out);
    else if (entry.isFile())
      out.set(rel, await fs.readFile(path.join(root, rel), "utf8"));
  }
  return out;
}

export interface SkillCatalog {
  skills: BundledSkill[];
  /** One message per skipped folder, or for an unreadable catalog. */
  problems: string[];
}

/** Reads every skill folder under `dir`. Never throws: problems are returned. */
export async function loadBundledSkills(dir: string): Promise<SkillCatalog> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (err) {
    return {
      skills: [],
      problems: [`Can't read bundled skills at ${dir}: ${String(err)}`],
    };
  }
  const skills: BundledSkill[] = [];
  const problems: string[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    try {
      const files = await readTree(path.join(dir, entry.name));
      skills.push(parseBundledSkill(entry.name, files));
    } catch (err) {
      problems.push(
        `Skipped bundled skill "${entry.name}": ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
  return { skills: sortSkills(skills), problems };
}
