import * as yaml from "js-yaml";

/**
 * Structural equality for values `js-yaml` produces (scalars, Dates, arrays,
 * plain objects). Pure on purpose: this file is bundled into the webview,
 * which has no Node built-ins such as `util`.
 */
function yamlValuesEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a instanceof Date || b instanceof Date) {
    return (
      a instanceof Date && b instanceof Date && a.getTime() === b.getTime()
    );
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item, i) => yamlValuesEqual(item, b[i]))
    );
  }
  if (typeof a === "object" && typeof b === "object" && a && b) {
    const aKeys = Object.keys(a);
    const bKeys = Object.keys(b);
    return (
      aKeys.length === bKeys.length &&
      aKeys.every(
        (k) =>
          Object.prototype.hasOwnProperty.call(b, k) &&
          yamlValuesEqual(
            (a as Record<string, unknown>)[k],
            (b as Record<string, unknown>)[k],
          ),
      )
    );
  }
  return false;
}

const FRONTMATTER_EXTRACT_RE =
  /^---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/;
const FRONTMATTER_EDIT_RE =
  /^---[ \t]*\r?\n((?:[\s\S]*?\r?\n)?)---[ \t]*(?:\r?\n|$)/;

export function extractFrontmatter(
  content: string,
): { yaml: string; body: string } | null {
  if (!content.startsWith("---")) return null;

  // Match frontmatter block in original content, preserving line endings.
  const match = content.match(FRONTMATTER_EXTRACT_RE);
  if (!match) return null;

  const yaml = match[1] ?? "";
  // Body is everything after the closing --- line (match[0] includes the
  // closing --- and its trailing newline).
  const body = content.slice(match[0].length);

  return { yaml, body };
}

export function parseFrontmatter(content: string): Record<string, unknown> {
  const extracted = extractFrontmatter(content);
  if (!extracted) return {};
  try {
    const parsed = yaml.load(extracted.yaml);
    return (parsed && typeof parsed === "object" ? parsed : {}) as Record<
      string,
      unknown
    >;
  } catch {
    return {};
  }
}

export function serializeFrontmatter(
  data: Record<string, unknown>,
  body: string,
): string {
  const yamlStr = yaml.dump(data, { lineWidth: -1 }).trimEnd();
  // Ensure body starts with newline for proper formatting
  const bodyWithNewline =
    body.startsWith("\n") || body.startsWith("\r") ? body : `\n${body}`;
  return `---\n${yamlStr}\n---\n${bodyWithNewline}`;
}

export type FrontmatterEditResult =
  { ok: true; content: string } | { ok: false; reason: string };

export class FrontmatterParseError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "FrontmatterParseError";
  }
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

type MappingResult =
  { ok: true; data: Record<string, unknown> } | { ok: false; reason: string };

function parseMapping(yamlText: string): MappingResult {
  // Blank or comment-only blocks are valid, empty frontmatter.
  if (yamlText.split(/\r?\n/).every((line) => /^\s*(#.*)?$/.test(line))) {
    return { ok: true, data: {} };
  }
  try {
    const parsed = yaml.load(yamlText);
    if (parsed === undefined || parsed === null) return { ok: true, data: {} };
    if (typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, reason: "the frontmatter is not a key/value block" };
    }
    return { ok: true, data: parsed as Record<string, unknown> };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, reason: message.split("\n")[0] };
  }
}

function sortedEntries(
  data: Record<string, unknown>,
): Array<[string, unknown]> {
  return Object.entries(data).sort(([a], [b]) => a.localeCompare(b));
}

function keyLineRegex(key: string): RegExp {
  const k = escapeRegExp(key);
  return new RegExp(`^(?:${k}|"${k}"|'${k}')[ \\t]*:(?:[ \\t]|\\r?\\n|$)`);
}

function stripEol(line: string): string {
  return line.replace(/\r?\n$/, "");
}

/** Last line belonging to the value that starts on `startIdx`. */
function valueRangeEnd(
  lines: string[],
  startIdx: number,
  keyRe: RegExp,
): number {
  const valueEmpty = stripEol(lines[startIdx]).replace(keyRe, "").trim() === "";
  let lastContent = startIdx;
  for (let i = startIdx + 1; i < lines.length; i++) {
    const bare = stripEol(lines[i]);
    if (bare.trim() === "") continue;
    const continuation =
      /^[ \t]/.test(bare) || (valueEmpty && /^-(?:[ \t]|$)/.test(bare));
    if (!continuation) break;
    lastContent = i;
  }
  return lastContent;
}

/** Removes one top-level key and its value lines, keeping every other byte. */
export function deleteFrontmatterField(
  content: string,
  key: string,
): FrontmatterEditResult {
  const match = content.match(FRONTMATTER_EDIT_RE);
  if (!match) return { ok: true, content };
  const yamlText = match[1];
  const original = parseMapping(yamlText);
  if (!original.ok) return { ok: false, reason: original.reason };
  if (!Object.prototype.hasOwnProperty.call(original.data, key)) {
    return { ok: true, content };
  }

  const lines = yamlText === "" ? [] : yamlText.split(/(?<=\n)/);
  const keyRe = keyLineRegex(key);
  const startIdx = lines.findIndex((line) => keyRe.test(line));
  if (startIdx === -1) return { ok: true, content };
  const lastContent = valueRangeEnd(lines, startIdx, keyRe);
  const nextLines = [
    ...lines.slice(0, startIdx),
    ...lines.slice(lastContent + 1),
  ];
  const blockStart = match[0].indexOf("\n") + 1;
  const updated =
    content.slice(0, blockStart) +
    nextLines.join("") +
    content.slice(blockStart + yamlText.length);

  const check = extractFrontmatter(updated);
  const actual = check ? parseMapping(check.yaml) : null;
  const expectedData = { ...original.data };
  delete expectedData[key];
  const expected = parseMapping(yaml.dump(expectedData, { lineWidth: -1 }));
  if (
    !actual?.ok ||
    !expected.ok ||
    !yamlValuesEqual(sortedEntries(actual.data), sortedEntries(expected.data))
  ) {
    return {
      ok: false,
      reason: `could not safely remove "${key}" from the frontmatter`,
    };
  }
  return { ok: true, content: updated };
}

/**
 * Sets one top-level frontmatter key by editing only that key's line(s) in the
 * original text; every other byte (comments, quoting, order, blank lines,
 * line endings) is kept. Returns `ok: false` without producing content when
 * the existing frontmatter cannot be parsed, so callers never overwrite a
 * file whose YAML they could not understand.
 */
export function editFrontmatterField(
  content: string,
  key: string,
  value: unknown,
): FrontmatterEditResult {
  const eol = content.slice(0, 2000).includes("\r\n") ? "\r\n" : "\n";
  const newLines = yaml
    .dump({ [key]: value }, { lineWidth: -1 })
    .trimEnd()
    .split("\n")
    .map((line) => line + eol);

  const match = content.match(FRONTMATTER_EDIT_RE);
  if (!match) {
    return {
      ok: true,
      content: `---${eol}${newLines.join("")}---${eol}${content}`,
    };
  }

  const yamlText = match[1];
  const original = parseMapping(yamlText);
  if (!original.ok) return { ok: false, reason: original.reason };

  const blockStart = match[0].indexOf("\n") + 1;
  const lines = yamlText === "" ? [] : yamlText.split(/(?<=\n)/);
  const keyRe = keyLineRegex(key);
  const startIdx = lines.findIndex((line) => keyRe.test(line));

  let nextLines: string[];
  if (startIdx === -1) {
    let end = lines.length;
    while (end > 0 && stripEol(lines[end - 1]).trim() === "") end--;
    const head = lines.slice(0, end);
    if (head.length > 0 && !head[head.length - 1].endsWith("\n")) {
      head[head.length - 1] += eol;
    }
    nextLines = [...head, ...newLines, ...lines.slice(end)];
  } else {
    const lastContent = valueRangeEnd(lines, startIdx, keyRe);
    nextLines = [
      ...lines.slice(0, startIdx),
      ...newLines,
      ...lines.slice(lastContent + 1),
    ];
  }

  const updated =
    content.slice(0, blockStart) +
    nextLines.join("") +
    content.slice(blockStart + yamlText.length);

  // Safety net: the edit must change exactly this key and nothing else.
  const check = extractFrontmatter(updated);
  const actual = check ? parseMapping(check.yaml) : null;
  const expected = parseMapping(
    yaml.dump({ ...original.data, [key]: value }, { lineWidth: -1 }),
  );
  if (
    !actual?.ok ||
    !expected.ok ||
    !yamlValuesEqual(sortedEntries(actual.data), sortedEntries(expected.data))
  ) {
    return {
      ok: false,
      reason: `could not safely edit "${key}" in the frontmatter`,
    };
  }
  return { ok: true, content: updated };
}

/**
 * Throwing wrapper over {@link editFrontmatterField}; throws
 * {@link FrontmatterParseError} instead of discarding unparseable frontmatter.
 */
export function setFrontmatterField(
  content: string,
  key: string,
  value: unknown,
): string {
  const result = editFrontmatterField(content, key, value);
  if (!result.ok) throw new FrontmatterParseError(result.reason);
  return result.content;
}

/**
 * Builds a file whose frontmatter is the existing file's keys plus `fields`
 * (the given keys win) followed by `body`. The existing body is dropped; only
 * its frontmatter survives. Pass `null` when the file does not exist yet.
 */
export function mergeFrontmatterFields(
  existingContent: string | null,
  fields: Record<string, unknown>,
  body: string,
): string {
  const existing = existingContent ? parseFrontmatter(existingContent) : {};
  const yamlStr = yaml
    .dump({ ...existing, ...fields }, { lineWidth: -1 })
    .trimEnd();
  return `---\n${yamlStr}\n---\n${body}`;
}
