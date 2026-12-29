/**
 * The `flow_*` write tools (spec 140, ADR 0016): fix a broken link, add a tag,
 * set a property, create a note from a template. One implementation for the
 * Language Model tools and the MCP server, so the two surfaces cannot drift.
 *
 * Every function resolves its path inside the workspace first and refuses
 * anything outside; none overwrites a note it was not asked to change. A
 * refusal throws `WriteToolError` before any byte is written. vscode-free
 * (lint:arch core-graph-boundary).
 */

import * as fs from "fs";
import * as path from "path";
import * as yaml from "js-yaml";
import {
  joinFrontmatter,
  splitFrontmatter,
  yamlScalar,
} from "./frontmatterLines";
import {
  maskMarkdownCode,
  rewriteOutsideCode,
} from "../../shared/markdownCode";
import { createIgnoreMatcher } from "../../shared/ignorePatterns";
import type { GraphSnapshot } from "./types";
import { normalizeDocParam, resolveDoc } from "./resolveDoc";
import { extractHashtags } from "./hashtags";

export class WriteToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WriteToolError";
  }
}

export const WRITE_TOOL_NAMES = [
  "flow_fix_broken_link",
  "flow_add_tag",
  "flow_set_property",
  "flow_create_note_from_template",
] as const;

export type WriteToolName = (typeof WRITE_TOOL_NAMES)[number];

export interface WriteToolOptions {
  /** Compute the result and preview without writing anything. */
  dryRun?: boolean;
}

export interface WriteToolResult {
  /** Workspace-relative path of the file that changed or was created. */
  file: string;
  summary: string;
  dryRun?: boolean;
  preview?: string;
}

function text(value: unknown, name: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new WriteToolError(`${name} must be a non-empty string.`);
  }
  return value.trim();
}

function isInside(root: string, candidate: string): boolean {
  const rel = path.relative(root, candidate);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

function realOrSelf(p: string): string {
  try {
    return fs.realpathSync(p);
  } catch {
    return p;
  }
}

/**
 * Absolute path of `p` (workspace-relative or absolute) when it lies inside
 * the workspace, symlinks resolved; otherwise a refusal.
 */
export function resolveInsideWorkspace(
  workspacePath: string,
  p: unknown,
  name = "path",
): string {
  const value = text(p, name);
  if (!workspacePath) {
    throw new WriteToolError(
      "No workspace. Pass the `workspace` argument (absolute path of the workspace root).",
    );
  }
  const root = realOrSelf(path.resolve(workspacePath));
  const abs = path.resolve(root, value);
  // Resolve symlinks of the deepest existing ancestor, so a link inside the
  // workspace that points out of it is refused too.
  let existing = abs;
  while (!fs.existsSync(existing) && existing !== path.dirname(existing)) {
    existing = path.dirname(existing);
  }
  const resolved = path.join(
    realOrSelf(existing),
    path.relative(existing, abs),
  );
  if (!isInside(root, resolved)) {
    throw new WriteToolError(
      `${value} is outside the workspace; refusing to write.`,
    );
  }
  return resolved;
}

const NOTE_EXTENSIONS = new Set([".md", ".markdown"]);

/** A note is a Markdown file: the write tools never touch json, yml, sh or anything else. */
export function resolveNoteInsideWorkspace(
  workspacePath: string,
  p: unknown,
  name = "path",
): string {
  const abs = resolveInsideWorkspace(workspacePath, p, name);
  if (!NOTE_EXTENSIONS.has(path.extname(abs).toLowerCase())) {
    throw new WriteToolError(
      `${name} must be a Markdown note (.md or .markdown); refusing to write ${String(p).trim()}.`,
    );
  }
  return abs;
}

/**
 * Turn a note argument (vault-relative path, absolute path, filename or
 * title) into a workspace-relative path with its extension. Unresolved values
 * pass through unchanged so create commands can use new paths and explicit
 * paths still fail on their own error.
 */
export function resolveNoteDocumentPath(
  graph: GraphSnapshot,
  workspacePath: string,
  value: unknown,
  name = "file",
): string {
  const raw = text(value, name);
  if (NOTE_EXTENSIONS.has(path.extname(raw).toLowerCase())) return raw;
  const resolved = resolveDoc(graph, normalizeDocParam(raw, workspacePath));
  if (resolved.status === "found") return resolved.path;
  if (resolved.status === "ambiguous") {
    throw new WriteToolError(
      `${name} "${raw}" is ambiguous: ${resolved.matches.join(", ")}`,
    );
  }
  throw new WriteToolError(
    `${name} "${raw}" was not found in the indexed vault.`,
  );
}

/**
 * The workspace a write tool may act on. An agent-supplied `workspace` is
 * honoured only when it is one of `allowed` (the open workspace folders,
 * FLOW_WORKSPACE_PATH, the server's indexed default); otherwise refused, so a
 * call cannot widen the boundary to `/`. Blank means the first allowed root.
 */
export function resolveWriteWorkspace(
  requested: unknown,
  allowed: ReadonlyArray<string | undefined>,
): string {
  const roots = allowed.filter((r): r is string => !!r && r.trim() !== "");
  if (roots.length === 0) {
    throw new WriteToolError(
      "No workspace is open. Open a workspace folder (or set FLOW_WORKSPACE_PATH) first.",
    );
  }
  const want = typeof requested === "string" ? requested.trim() : "";
  if (!want) return roots[0];
  const real = (p: string) => realOrSelf(path.resolve(p));
  const hit = roots.find((r) => real(r) === real(want));
  if (!hit) {
    throw new WriteToolError(
      "The workspace argument is not an open workspace; refusing to write.",
    );
  }
  return hit;
}

function relativeTo(workspacePath: string, abs: string): string {
  const root = realOrSelf(path.resolve(workspacePath));
  return path.relative(root, abs).split(path.sep).join("/");
}
function readNote(abs: string, shown: string): string {
  try {
    return fs.readFileSync(abs, "utf8");
  } catch {
    throw new WriteToolError(`${shown} does not exist or cannot be read.`);
  }
}
// Root bypasses mode bits, but a file marked read-only must still be refused.
function isReadOnlyOnDisk(abs: string): boolean {
  if (process.platform === "win32") return false;
  try {
    return (fs.statSync(abs).mode & 0o222) === 0;
  } catch {
    return false;
  }
}
function writeNoteFile(
  abs: string,
  content: string,
  rel: string,
  flag?: "wx",
): void {
  if (isReadOnlyOnDisk(abs))
    throw new WriteToolError(
      `Cannot write ${rel}: it is read-only, locked or permission denied.`,
    );
  try {
    fs.writeFileSync(abs, content, flag ? { flag } : {});
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "EEXIST")
      throw new WriteToolError(
        `${rel} already exists; it was not overwritten.`,
      );
    if (code === "EPERM" || code === "EACCES" || code === "EROFS")
      throw new WriteToolError(
        `Cannot write ${rel}: it is read-only, locked or permission denied.`,
      );
    const detail = err instanceof Error ? err.message : String(err);
    throw new WriteToolError(`Could not write ${rel}: ${detail}`);
  }
}
// ── Frontmatter (line based, so untouched keys keep their formatting) ───────
function rejectChars(
  value: string,
  name: string,
  pattern: RegExp,
  description: string,
): string {
  if (pattern.test(value)) {
    throw new WriteToolError(`${name} must not contain ${description}.`);
  }
  return value;
}

/** True when `replacement` names a file already in the workspace. */
function replacementExists(
  workspacePath: string,
  sourceAbs: string,
  replacement: string,
): boolean {
  const root = realOrSelf(path.resolve(workspacePath));
  const sourceDir = path.dirname(sourceAbs);
  const candidates: string[] = [];
  const names = [replacement];
  if (!path.extname(replacement)) {
    names.push(`${replacement}.md`, `${replacement}.markdown`);
  }
  for (const name of names) {
    for (const base of [root, sourceDir]) {
      const abs = path.resolve(base, name);
      if (isInside(root, abs)) candidates.push(abs);
    }
  }
  for (const abs of candidates) {
    try {
      if (fs.statSync(abs).isFile()) return true;
    } catch {
      // try the next candidate
    }
  }
  if (replacement.includes("/") || replacement.includes("\\")) return false;

  const wanted = replacement.toLowerCase();
  const wantedStem = wanted.replace(/\.(md|markdown)$/i, "");
  const hasExt = path.extname(replacement) !== "";
  const visit = (dir: string): boolean => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return false;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (entry.name === "node_modules" || entry.name.startsWith(".")) {
          continue;
        }
        if (visit(path.join(dir, entry.name))) return true;
      } else if (entry.isFile()) {
        const lower = entry.name.toLowerCase();
        if (
          lower === wanted ||
          (!hasExt && lower.replace(/\.(md|markdown)$/i, "") === wantedStem)
        ) {
          return true;
        }
      }
    }
    return false;
  };
  return visit(root);
}

/** Index of the top-level `key:` line, or -1. */
function findKey(fm: string[], key: string): number {
  const lower = key.toLowerCase();
  return fm.findIndex(
    (line) =>
      /^[^\s#-]/.test(line) &&
      line
        .slice(0, line.indexOf(":") >= 0 ? line.indexOf(":") : 0)
        .trim()
        .toLowerCase() === lower,
  );
}

/** One past the last line that belongs to the key at `index`. */
function keyEnd(fm: string[], index: number): number {
  let end = index + 1;
  while (end < fm.length && /^(\s+|-\s)/.test(fm[end])) end++;
  return end;
}

/** Split a YAML inline value from a trailing ` # comment`. */
function splitYamlComment(raw: string): { value: string; comment: string } {
  let quote: string | null = null;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (quote) {
      if (c === "\\" && quote === '"') i++;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === "#" && (i === 0 || /\s/.test(raw[i - 1]))) {
      return { value: raw.slice(0, i).trimEnd(), comment: raw.slice(i) };
    }
  }
  return { value: raw.trim(), comment: "" };
}

function tagList(value: unknown): string[] {
  if (value === null || value === undefined) return [];
  const items = Array.isArray(value) ? value : [value];
  if (items.some((item) => typeof item !== "string")) {
    throw new WriteToolError(
      "tags must be a list of strings; nothing was changed.",
    );
  }
  return (items as string[]).map((s) => s.trim()).filter(Boolean);
}

function formatTagsLine(tags: string[], comment: string): string {
  const flow = tags.map(yamlScalar).join(", ");
  return `tags: [${flow}]${comment ? ` ${comment}` : ""}`;
}

// ── Tools ────────────────────────────────────────────────────────────────

/** Rewrite `[[target]]` (any heading or alias) and `](target)` to `replacement`. */
export function fixBrokenLink(
  workspacePath: string,
  input: Record<string, unknown>,
  ignoreText = "",
  options: WriteToolOptions = {},
): WriteToolResult {
  const abs = resolveNoteInsideWorkspace(workspacePath, input.file, "file");
  const target = text(input.target, "target");
  const replacement = rejectChars(
    text(input.replacement, "replacement"),
    "replacement",
    /[[\]|\r\n]/,
    '"|", "[", "]" or line breaks',
  );
  const rel = relativeTo(workspacePath, abs);
  const ignore = createIgnoreMatcher(ignoreText, {
    caseInsensitive: process.platform !== "linux",
  }).match(rel);
  if (ignore.ignored) {
    throw new WriteToolError(
      `${rel} is on the Link Guardian ignore list (setting linkGuardian.ignore, rule "${ignore.pattern ?? ""}"); its links are not edited.`,
    );
  }
  if (!replacementExists(workspacePath, abs, replacement)) {
    throw new WriteToolError(
      `replacement "${replacement}" does not match an existing note or file in the workspace; nothing was changed.`,
    );
  }
  const source = readNote(abs, rel);
  let count = 0;
  const same = (a: string) => a.trim().toLowerCase() === target.toLowerCase();
  // Links shown as code (inline spans, fences) are examples, not links.
  const next = rewriteOutsideCode(source, (text) =>
    text
      .replace(
        /\[\[([^\]|#]+)((?:#[^\]|]*)?)((?:\|[^\]]*)?)\]\]/g,
        (whole, to: string, heading: string, alias: string) => {
          if (!same(to)) return whole;
          count++;
          return `[[${replacement}${heading}${alias}]]`;
        },
      )
      .replace(/\]\(([^)\s]+)\)/g, (whole, to: string) => {
        if (to !== target) return whole;
        count++;
        return `](${replacement})`;
      }),
  );
  if (count === 0) {
    throw new WriteToolError(
      `${rel} has no link to "${target}"; nothing was changed.`,
    );
  }
  if (next === source) {
    throw new WriteToolError(
      `${rel} already links to "${replacement}"; nothing was changed.`,
    );
  }
  if (options.dryRun) {
    return {
      file: rel,
      summary: `Would replace ${count} link(s) to "${target}" with "${replacement}" in ${rel}.`,
      dryRun: true,
      preview: next,
    };
  }
  writeNoteFile(abs, next, rel);
  return {
    file: rel,
    summary: `Replaced ${count} link(s) to "${target}" with "${replacement}" in ${rel}.`,
  };
}

/** Add `tag` to the frontmatter `tags`, once. Creates frontmatter when missing. */
export function addTag(
  workspacePath: string,
  input: Record<string, unknown>,
  _ignoreText = "",
  options: WriteToolOptions = {},
): WriteToolResult {
  const abs = resolveNoteInsideWorkspace(workspacePath, input.file, "file");
  const tag = text(input.tag, "tag").replace(/^#+/, "").trim();
  if (!tag || /\s/.test(tag)) {
    throw new WriteToolError("tag must be one word, without spaces.");
  }
  const rel = relativeTo(workspacePath, abs);
  const source = readNote(abs, rel);
  const { fm, eol, body, bom } = splitFrontmatter(source);
  const inlineTags = maskMarkdownCode(body, {
    htmlComments: true,
    obsidianComments: true,
  })
    .split("\n")
    .flatMap((line) =>
      extractHashtags(line).map(({ label }) => label.toLowerCase()),
    );
  if (inlineTags.includes(tag.toLowerCase())) {
    return { file: rel, summary: `${rel} already has tag "${tag}".` };
  }
  if (!fm) {
    const next = joinFrontmatter([formatTagsLine([tag], "")], eol, body, bom);
    if (options.dryRun) {
      return {
        file: rel,
        summary: `Would add tag "${tag}" to ${rel}.`,
        dryRun: true,
        preview: next,
      };
    }
    writeNoteFile(abs, next, rel);
    return { file: rel, summary: `Added tag "${tag}" to ${rel}.` };
  }
  const at = findKey(fm, "tags");
  if (at < 0) {
    fm.push(formatTagsLine([tag], ""));
  } else {
    const end = keyEnd(fm, at);
    const raw = fm[at].slice(fm[at].indexOf(":") + 1).trim();
    const { value, comment } = splitYamlComment(raw);
    const snippet = value
      ? `tags: ${value}`
      : `tags:\n${fm.slice(at + 1, end).join("\n")}`;
    let existing: unknown;
    try {
      const parsed = yaml.load(snippet);
      existing =
        parsed && typeof parsed === "object" && "tags" in parsed
          ? (parsed as Record<string, unknown>).tags
          : parsed;
    } catch {
      throw new WriteToolError(
        `${rel} has invalid tags YAML; nothing was changed.`,
      );
    }
    const tags = tagList(existing);
    if (
      tags.some((t) => t.replace(/^#/, "").toLowerCase() === tag.toLowerCase())
    ) {
      return { file: rel, summary: `${rel} already has tag "${tag}".` };
    }
    tags.push(tag);
    fm.splice(at, end - at, formatTagsLine(tags, comment));
  }
  const next = joinFrontmatter(fm, eol, body, bom);
  if (options.dryRun) {
    return {
      file: rel,
      summary: `Would add tag "${tag}" to ${rel}.`,
      dryRun: true,
      preview: next,
    };
  }
  writeNoteFile(abs, next, rel);
  return { file: rel, summary: `Added tag "${tag}" to ${rel}.` };
}

/** Set one frontmatter property, replacing its value. Creates frontmatter when missing. */
export function setProperty(
  workspacePath: string,
  input: Record<string, unknown>,
  _ignoreText = "",
  options: WriteToolOptions = {},
): WriteToolResult {
  const abs = resolveNoteInsideWorkspace(workspacePath, input.file, "file");
  const key = text(input.key, "key");
  if (!/^[A-Za-z_][\w .-]*$/.test(key)) {
    throw new WriteToolError(
      "key must start with a letter and use letters, digits, spaces, '.', '_' or '-'.",
    );
  }
  if (typeof input.value !== "string") {
    throw new WriteToolError("value must be a string.");
  }
  const line = `${key}: ${yamlScalar(input.value.trim())}`;
  const rel = relativeTo(workspacePath, abs);
  const source = readNote(abs, rel);
  const { fm, eol, body, bom } = splitFrontmatter(source);
  let next: string;
  if (!fm) {
    next = joinFrontmatter([line], eol, body, bom);
  } else {
    const at = findKey(fm, key);
    if (at < 0) fm.push(line);
    else fm.splice(at, keyEnd(fm, at) - at, line);
    next = joinFrontmatter(fm, eol, body, bom);
  }
  if (options.dryRun) {
    return {
      file: rel,
      summary: `Would set ${key} in ${rel}.`,
      dryRun: true,
      preview: next,
    };
  }
  writeNoteFile(abs, next, rel);
  return { file: rel, summary: `Set ${key} in ${rel}.` };
}

/** Create a new note, optionally from a template (`{{title}}` is filled). Never overwrites. */
export function createNoteFromTemplate(
  workspacePath: string,
  input: Record<string, unknown>,
  _ignoreText = "",
  options: WriteToolOptions = {},
): WriteToolResult {
  const raw = text(input.path, "path");
  const named = path.extname(raw) ? raw : `${raw}.md`;
  const abs = resolveNoteInsideWorkspace(workspacePath, named, "path");
  const rel = relativeTo(workspacePath, abs);
  const title =
    typeof input.title === "string" && input.title.trim()
      ? input.title.trim()
      : path.basename(abs, path.extname(abs));
  let template = "# {{title}}\n";
  if (typeof input.template === "string" && input.template.trim()) {
    const tplAbs = resolveNoteInsideWorkspace(
      workspacePath,
      input.template,
      "template",
    );
    template = readNote(tplAbs, relativeTo(workspacePath, tplAbs));
  }
  if (fs.existsSync(abs)) {
    throw new WriteToolError(`${rel} already exists; it was not overwritten.`);
  }
  const content = template.replace(/\{\{\s*title\s*\}\}/g, () => title);
  if (options.dryRun) {
    return {
      file: rel,
      summary: `Would create ${rel}.`,
      dryRun: true,
      preview: content,
    };
  }
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  // `wx`: fail instead of overwriting if the note appeared in the meantime.
  writeNoteFile(abs, content, rel, "wx");
  return { file: rel, summary: `Created ${rel}.` };
}

function insertRelatedLink(content: string, bullet: string): string {
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);
  const headingIdx = lines.findIndex((l) =>
    /^##\s+Related\s*$/i.test(l.trim()),
  );
  if (headingIdx >= 0) {
    let end = headingIdx + 1;
    while (end < lines.length && !/^#{1,6}\s/.test(lines[end])) end++;
    let insertAt = end;
    while (insertAt > headingIdx + 1 && lines[insertAt - 1].trim() === "") {
      insertAt--;
    }
    if (insertAt > headingIdx + 1) {
      const previous = lines[insertAt - 1];
      const isList = /^\s*(?:[-*+]|\d+[.)])\s+/.test(previous);
      lines.splice(insertAt, 0, ...(isList ? [bullet] : ["", bullet]));
    } else {
      const nextIsText =
        insertAt < lines.length && lines[insertAt].trim() !== "";
      lines.splice(insertAt, 0, "", bullet, ...(nextIsText ? [""] : []));
    }
    return lines.join(eol);
  }
  const trimmed = content.replace(/\s+$/, "");
  return `${trimmed}${eol}${eol}## Related${eol}${eol}${bullet}${eol}`;
}
export interface LinkNoteResult extends WriteToolResult {
  changed: boolean;
}

/**
 * Add a `[[target#heading|alias]]` link under the source note's Related
 * section. Idempotent: if the source already links to the target, nothing is
 * written. Exported for the CLI (and future editor commands) from the shared
 * write engine; not yet a `flow_*` LM tool.
 */
export function linkNote(
  workspacePath: string,
  graph: GraphSnapshot,
  input: Record<string, unknown>,
  options: WriteToolOptions = {},
): LinkNoteResult {
  const sourceArg = text(input.source, "source");
  const targetArg = text(input.target, "target");
  const heading =
    typeof input.heading === "string"
      ? rejectChars(
          input.heading.trim(),
          "heading",
          /[[\]|#\r\n]/,
          '"#", "|", "[", "]" or line breaks',
        )
      : "";
  const alias =
    typeof input.alias === "string"
      ? rejectChars(
          input.alias.trim(),
          "alias",
          /[[\]|\r\n]/,
          '"|", "[", "]" or line breaks',
        )
      : "";
  const sourceResolved = resolveDoc(
    graph,
    normalizeDocParam(sourceArg, workspacePath),
  );
  let sourceRel: string;
  let sourceAbs: string;
  if (sourceResolved.status === "ambiguous") {
    throw new WriteToolError(
      `source "${sourceArg}" is ambiguous: ${sourceResolved.matches.join(", ")}`,
    );
  } else if (sourceResolved.status === "found") {
    sourceRel = sourceResolved.path;
    sourceAbs = resolveNoteInsideWorkspace(workspacePath, sourceRel, "source");
  } else {
    const missing = () =>
      new WriteToolError(
        `source "${sourceArg}" was not found in the indexed vault.`,
      );
    try {
      sourceAbs = resolveNoteInsideWorkspace(
        workspacePath,
        sourceArg,
        "source",
      );
    } catch (err) {
      if (err instanceof WriteToolError) {
        if (err.message.includes("outside the workspace")) throw err;
        if (
          err.message.includes("must be a Markdown note") &&
          (path.extname(sourceArg) ||
            fs.existsSync(path.resolve(workspacePath, sourceArg)))
        ) {
          throw err;
        }
      }
      throw missing();
    }
    if (!fs.existsSync(sourceAbs)) throw missing();
    sourceRel = relativeTo(workspacePath, sourceAbs);
  }
  const targetResolved = resolveDoc(
    graph,
    normalizeDocParam(targetArg, workspacePath),
  );
  if (targetResolved.status !== "found") {
    throw new WriteToolError(
      targetResolved.status === "ambiguous"
        ? `target "${targetArg}" is ambiguous: ${targetResolved.matches.join(", ")}`
        : `target "${targetArg}" was not found in the indexed vault.`,
    );
  }
  const targetPath = targetResolved.path;
  if (graph.documents[sourceRel]?.outgoing.some((l) => l.to === targetPath)) {
    return {
      file: sourceRel,
      summary: `${sourceRel} already links to ${targetPath}; nothing changed.`,
      changed: false,
    };
  }
  const stem = path.basename(targetPath).replace(/\.(md|markdown)$/i, "");
  const stemResolved = resolveDoc(graph, stem);
  const titleResolved = resolveDoc(graph, targetResolved.title);
  let ident =
    stemResolved.status === "found" && stemResolved.path === targetPath
      ? stem
      : titleResolved.status === "found" && titleResolved.path === targetPath
        ? targetResolved.title
        : targetPath.replace(/\.(md|markdown)$/i, "");
  if (heading) ident += `#${heading}`;
  if (alias) ident += `|${alias}`;
  const source = readNote(sourceAbs, sourceRel);
  const next = insertRelatedLink(source, `- [[${ident}]]`);
  if (options.dryRun) {
    return {
      file: sourceRel,
      summary: `Would add [[${ident}]] under ## Related in ${sourceRel}.`,
      dryRun: true,
      preview: next,
      changed: true,
    };
  }
  writeNoteFile(sourceAbs, next, sourceRel);
  return {
    file: sourceRel,
    summary: `Linked ${sourceRel} to [[${ident}]].`,
    changed: true,
  };
}

const RUNNERS: Record<
  WriteToolName,
  (
    ws: string,
    input: Record<string, unknown>,
    ignoreText?: string,
    options?: WriteToolOptions,
  ) => WriteToolResult
> = {
  flow_fix_broken_link: fixBrokenLink,
  flow_add_tag: addTag,
  flow_set_property: setProperty,
  flow_create_note_from_template: createNoteFromTemplate,
};

export function isWriteTool(name: string): name is WriteToolName {
  return (WRITE_TOOL_NAMES as readonly string[]).includes(name);
}

export function runWriteTool(
  name: WriteToolName,
  workspacePath: string,
  input: Record<string, unknown>,
  /** The Link Guardian ignore list text (spec 155); empty means nothing is ignored. */
  ignoreText = "",
  options: WriteToolOptions = {},
): WriteToolResult {
  return RUNNERS[name](workspacePath, input, ignoreText, options);
}

/** The words a confirmation prompt shows: the file(s) and the change. Never throws, writes nothing. */
export function describeWriteTool(
  name: WriteToolName,
  input: Record<string, unknown>,
): { title: string; message: string } {
  const s = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
  switch (name) {
    case "flow_fix_broken_link":
      return {
        title: "Fix a broken link",
        message:
          `Change ${s(input.file)}: replace links to "${s(input.target)}" ` +
          `with [[${s(input.replacement)}]].`,
      };
    case "flow_add_tag":
      return {
        title: "Add a tag",
        message: `Change ${s(input.file)}: add the tag "${s(input.tag).replace(/^#+/, "")}" to its frontmatter.`,
      };
    case "flow_set_property":
      return {
        title: "Set a property",
        message: `Change ${s(input.file)}: set "${s(input.key)}" to "${s(input.value)}" in its frontmatter.`,
      };
    case "flow_create_note_from_template":
      return {
        title: "Create a note",
        message:
          `Create ${s(input.path)}` +
          (s(input.template) ? ` from the template ${s(input.template)}` : "") +
          ". An existing note is never overwritten.",
      };
  }
}
