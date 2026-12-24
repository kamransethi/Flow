/**
 * One parser for wikilink syntax: `[[target]]`, `[[target|alias]]`,
 * `[[target#heading]]`, `[[target#^block]]` and `![[target]]`.
 *
 * Kept pure so the webview tokenizer, the host indexer, Link Guardian,
 * previews and the rename rewriter all agree on where the target ends and
 * the fragment/alias begins (ADR 0032).
 */

export interface WikilinkParts {
  /** Note/attachment target, without `#fragment` or `|alias`. */
  target: string;
  /** `#fragment` without the leading `#`; empty when absent. */
  fragment: string;
  /** Display label after `|`; empty when absent. */
  alias: string;
  /** `target` plus `#fragment` (what a node's identifier stores). */
  identifier: string;
}

export interface ParsedWikilink extends WikilinkParts {
  raw: string;
  embedded: boolean;
}

/** Remove backslash escapes the wikilink syntax uses for `\\ \| \# \[ \]`. */
export function unescapeWikilinkPart(value: string): string {
  return value.replace(/\\([\\|#[\]])/g, "$1");
}

function firstUnescaped(text: string, needle: string): number {
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\\") {
      i++;
      continue;
    }
    if (text[i] === needle) return i;
  }
  return -1;
}

/**
 * Parse the text between `[[` and `]]`. In a GFM table a pipe is written
 * `\|`; that is still the alias separator, so a backslash immediately before
 * the pipe is dropped from the target.
 */
export function parseWikilinkInner(inner: string): WikilinkParts {
  let targetPart = inner;
  let alias = "";
  const pipe = inner.indexOf("|");
  if (pipe !== -1) {
    targetPart = inner.slice(0, pipe);
    if (targetPart.endsWith("\\")) targetPart = targetPart.slice(0, -1);
    alias = unescapeWikilinkPart(inner.slice(pipe + 1).trim());
  }
  let fragment = "";
  const hash = firstUnescaped(targetPart, "#");
  if (hash !== -1) {
    fragment = unescapeWikilinkPart(targetPart.slice(hash + 1).trim());
    targetPart = targetPart.slice(0, hash);
  }
  const target = unescapeWikilinkPart(targetPart.trim());
  return {
    target,
    fragment,
    alias,
    identifier: fragment ? `${target}#${fragment}` : target,
  };
}

/** Split an identifier (`"note#Heading"`) into its target and fragment. */
export function splitWikilinkIdentifier(identifier: string): {
  target: string;
  fragment: string;
} {
  const hash = firstUnescaped(identifier, "#");
  if (hash === -1) return { target: identifier.trim(), fragment: "" };
  return {
    target: identifier.slice(0, hash).trim(),
    fragment: identifier.slice(hash + 1).trim(),
  };
}

/** Parse a complete wikilink token (`[[...]]` or `![[...]]`). */
export function parseWikilink(raw: string): ParsedWikilink | null {
  const trimmed = raw.trim();
  const match = /^(!?)\[\[([^\n]+?)\]\]$/.exec(trimmed);
  if (!match) return null;
  const inner = parseWikilinkInner(match[2]);
  if (!inner.target) return null;
  return { ...inner, raw: trimmed, embedded: match[1] === "!" };
}

/** Rebuild canonical Markdown for a wikilink. */
export function formatWikilink(parts: {
  identifier?: string;
  target?: string;
  fragment?: string;
  alias?: string;
  embedded?: boolean;
}): string {
  const id =
    parts.identifier ??
    `${parts.target ?? ""}${parts.fragment ? `#${parts.fragment}` : ""}`;
  const alias = parts.alias ? `|${parts.alias}` : "";
  return `${parts.embedded ? "!" : ""}[[${id}${alias}]]`;
}

/**
 * A wikilink target's link-level fragment: a heading/anchor after `#`, or a
 * block reference (`#^id`). `blockId` is set for the latter without the `^`.
 */
export function wikilinkFragmentKind(fragment: string): {
  kind: "none" | "heading" | "block";
  value: string;
} {
  if (!fragment) return { kind: "none", value: "" };
  if (fragment.startsWith("^")) {
    return { kind: "block", value: fragment.slice(1) };
  }
  return { kind: "heading", value: fragment };
}
