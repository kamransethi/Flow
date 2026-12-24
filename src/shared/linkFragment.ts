/**
 * The `#fragment` a stored link points at. Pure, shared by the host's
 * navigation context and the graph queries the MCP server runs.
 */

/** The decoded `#fragment` of a markdown href, without the `#`, or null. */
export function hrefFragment(rawTarget: string): string | null {
  let target = rawTarget.trim();
  if (target.startsWith("<") && target.endsWith(">")) {
    target = target.slice(1, -1).trim();
  }
  const hash = target.indexOf("#");
  if (hash === -1) return null;
  const fragment = target.slice(hash + 1).trim();
  if (!fragment) return null;
  try {
    return decodeURIComponent(fragment);
  } catch {
    return fragment;
  }
}

function wikilinkBase(name: string): string {
  return name
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\.\//, "")
    .replace(/^\//, "")
    .toLowerCase()
    .replace(/\.(md|markdown)$/, "");
}

const WIKILINK_IN_TEXT = /\[\[([^\]]+)\]\]/g;

/**
 * The `#heading` part of the wikilink to `target` in `text`. The index stores
 * a wikilink's target without its heading, so the line excerpt is the only
 * place the heading survives; null when the excerpt has no such wikilink.
 */
export function wikilinkFragmentInText(
  text: string,
  target: string,
): string | null {
  const wanted = wikilinkBase(target);
  for (const match of text.matchAll(WIKILINK_IN_TEXT)) {
    const inner = match[1].replace(/\\([\\|#[\]])/g, "$1");
    const pipe = inner.indexOf("|");
    const name = pipe === -1 ? inner : inner.slice(0, pipe);
    const hash = name.indexOf("#");
    if (hash === -1) continue;
    if (wikilinkBase(name.slice(0, hash)) !== wanted) continue;
    const fragment = name.slice(hash + 1).trim();
    if (fragment) return fragment;
  }
  return null;
}

/** The section a stored link points at: the href fragment of a markdown
 * link, the `#heading` of a wikilink. Null when the link names no section. */
export function linkFragment(link: {
  rawTarget?: string;
  target: string;
  linkType?: "wikilink" | "markdown";
  text: string;
}): string | null {
  if ((link.linkType ?? "wikilink") === "markdown") {
    return hrefFragment(link.rawTarget ?? link.target);
  }
  return wikilinkFragmentInText(link.text, link.rawTarget ?? link.target);
}
