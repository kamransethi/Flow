/**
 * Pure wikilink rewriting — no filesystem or VS Code API access.
 *
 * Extracted so it can be unit-tested independently of the VS Code extension host.
 */

import { rewriteOutsideCode } from "../../shared/markdownCode";
import {
  formatWikilink,
  parseWikilinkInner,
} from "../../shared/wikilinkSyntax";

const NOTE_EXT_RE = /\.(md|markdown)$/i;

function normalizeTargetKey(raw: string): { key: string; ext: string } {
  let value = raw
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\.?\//, "");
  const ext = NOTE_EXT_RE.exec(value)?.[0] ?? "";
  value = value.replace(NOTE_EXT_RE, "");
  return { key: value, ext };
}

function replaceWikilinkTokens(
  text: string,
  mapTarget: (target: string) => string | null,
): { content: string; replacements: number } {
  let replacements = 0;
  const content = text.replace(
    /(!?)\[\[([^\]\n]+)\]\]/g,
    (match, bang: string, inner: string) => {
      const parts = parseWikilinkInner(inner);
      if (!parts.target) return match;
      const next = mapTarget(parts.target);
      if (next === null) return match;
      const rebuilt = formatWikilink({
        identifier: next + (parts.fragment ? `#${parts.fragment}` : ""),
        alias: parts.alias,
        embedded: bang === "!",
      });
      if (rebuilt === match) return match;
      replacements++;
      return rebuilt;
    },
  );
  return { content, replacements };
}

function suffixSegments(value: string, count: number): string {
  return value.split("/").slice(-count).join("/");
}

export interface WikilinkRewriteCounted {
  content: string;
  replacements: number;
  changed: boolean;
}

/**
 * Rewrite every wikilink form that pointed at a renamed/moved file:
 * basename forms (when the stem changed), folder-qualified full paths,
 * folder-suffix forms (`sub/old` for `docs/sub/old`), `#fragment` anchors,
 * aliases and embeds. Matching is case-insensitive like note resolution.
 * Code spans/fences are left untouched.
 */
export function rewriteWikilinksForRename(
  content: string,
  oldIdentifier: string,
  newIdentifier: string,
  oldRelIdentifier: string,
  newRelIdentifier: string,
): WikilinkRewriteCounted {
  const oldBase = normalizeTargetKey(oldIdentifier).key.toLowerCase();
  const newBase = normalizeTargetKey(newIdentifier).key;
  const oldRel = normalizeTargetKey(oldRelIdentifier).key.toLowerCase();
  const newRel = normalizeTargetKey(newRelIdentifier).key;
  if (
    oldBase === newBase.toLowerCase() &&
    oldRel === newRel.toLowerCase() &&
    oldIdentifier === newIdentifier &&
    oldRelIdentifier === newRelIdentifier
  ) {
    return { content, replacements: 0, changed: false };
  }

  let replacements = 0;
  const rewritten = rewriteOutsideCode(content, (text) => {
    const result = replaceWikilinkTokens(text, (rawTarget) => {
      const { key, ext } = normalizeTargetKey(rawTarget);
      const lower = key.toLowerCase();
      if (!lower) return null;
      let next: string | null = null;
      if (lower.includes("/")) {
        if (lower === oldRel) {
          next = newRel;
        } else if (oldRel.endsWith("/" + lower)) {
          const count = lower.split("/").length;
          next = suffixSegments(newRel, count);
        } else if (lower.endsWith("/" + oldRel)) {
          const prefix = lower.slice(0, lower.length - oldRel.length - 1);
          next = `${prefix}/${newRel}`;
        }
      } else if (oldBase !== newBase.toLowerCase() && lower === oldBase) {
        next = newBase;
      }
      if (next === null) return null;
      if (next === key) return null;
      return `${next}${ext}`;
    });
    replacements += result.replacements;
    return result.content;
  });
  return {
    content: rewritten,
    replacements,
    changed: rewritten !== content,
  };
}

/**
 * Rewrite folder renaming/moving: path-qualified targets under the old
 * folder (`docs/old/note`) follow the folder; basename links stay valid.
 */
export function rewriteWikilinksForFolderRename(
  content: string,
  oldFolderRel: string,
  newFolderRel: string,
): WikilinkRewriteCounted {
  const oldPrefix = normalizeTargetKey(oldFolderRel).key.toLowerCase();
  const newPrefix = normalizeTargetKey(newFolderRel).key;
  if (!oldPrefix || oldPrefix === newPrefix.toLowerCase()) {
    return { content, replacements: 0, changed: false };
  }
  let replacements = 0;
  const rewritten = rewriteOutsideCode(content, (text) => {
    const result = replaceWikilinkTokens(text, (rawTarget) => {
      const { key, ext } = normalizeTargetKey(rawTarget);
      const lower = key.toLowerCase();
      if (lower === oldPrefix) return `${newPrefix}${ext}`;
      if (!lower.startsWith(oldPrefix + "/")) return null;
      return `${newPrefix}${key.slice(oldPrefix.length)}${ext}`;
    });
    replacements += result.replacements;
    return result.content;
  });
  return {
    content: rewritten,
    replacements,
    changed: rewritten !== content,
  };
}

/**
 * Legacy-compatible wrapper used by tests and callers that only need the
 * rewritten text; `rewriteWikilinksForRename` also reports the change count.
 */
export function rewriteWikilinksInContent(
  content: string,
  oldIdentifier: string,
  newIdentifier: string,
  oldRelIdentifier: string,
  newRelIdentifier: string,
): string {
  return rewriteWikilinksForRename(
    content,
    oldIdentifier,
    newIdentifier,
    oldRelIdentifier,
    newRelIdentifier,
  ).content;
}
