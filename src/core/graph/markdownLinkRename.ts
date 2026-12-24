import { rewriteOutsideCode } from "../../shared/markdownCode";
import { pathStyleFor } from "./pathStyle";

// Matches [text](href) and ![alt](href), capturing the bracket part and the full href content.
// Intentionally broad — we filter non-file hrefs inside the function.
// One level of balanced parens, like the indexer, so `x_(1).md` is whole.
const MARKDOWN_LINK_REGEX = /(!?\[[^\]]*\])\(((?:[^()]|\([^()]*\))+)\)/g;

// Matches [text](<href>) and ![alt](<href>) with angle-bracket escapes for spaces.
const MARKDOWN_LINK_ANGLE_REGEX = /(!?\[[^\]]*\]\(<)([^>]+)(>)/g;

// Matches <img ... src="..." ...> and <img ... src='...' ...>
const IMG_SRC_REGEX = /(<img\b[^>]*?(?<![\w-])src\s*=\s*["'])([^"']+)(["'])/gi;

// Matches <a ... href="..." ...> — the anchor counterpart of IMG_SRC_REGEX.
const A_HREF_REGEX = /(<a\b[^>]*?(?<![\w-])href\s*=\s*["'])([^"']+)(["'])/gi;

// Matches a reference-style link definition line: `[label]: ./target.md "Title"`.
// Up to three leading spaces, per CommonMark. The href may be `<...>`-escaped.
const REF_DEF_REGEX = /^( {0,3}\[[^\]]+\]:[ \t]*)(<[^>]*>|\S+)(.*)$/gm;

/**
 * Rewrite relative markdown links inside `content` that resolve to `oldTargetFsPath`,
 * replacing their href with a new path relative to `newTargetFsPath`.
 *
 * Pure function — no filesystem or VS Code API access. Safe to call from tests.
 *
 * Only rewrites links where the resolved absolute path exactly matches
 * `oldTargetFsPath`. External URLs, anchor-only hrefs, and unrelated paths
 * are left untouched.
 *
 * Handles three link formats:
 * - Markdown links: [text](href)
 * - Angle-bracket escapes: [text](<href with spaces>)
 * - HTML img tags: <img src="...">
 */
export function rewriteMarkdownLinksInContent(
  content: string,
  sourceFsPath: string,
  oldTargetFsPath: string,
  newTargetFsPath: string,
  workspacePath?: string,
): string {
  return rewriteMarkdownLinksCounted(
    content,
    sourceFsPath,
    oldTargetFsPath,
    newTargetFsPath,
    workspacePath,
  ).content;
}

/**
 * Same rewrite as `rewriteMarkdownLinksInContent`, but also reports how many
 * individual references were changed. The count is what users are told after a
 * rename ("Fixed 6 links in 2 files"); reporting the file count as if it were
 * a link count makes a complete fix look like a partial one.
 */
export function rewriteMarkdownLinksCounted(
  content: string,
  sourceFsPath: string,
  oldTargetFsPath: string,
  newTargetFsPath: string,
  workspacePath?: string,
): { content: string; replacements: number } {
  if (oldTargetFsPath === newTargetFsPath) return { content, replacements: 0 };
  const p = pathStyleFor(
    sourceFsPath,
    oldTargetFsPath,
    newTargetFsPath,
    workspacePath,
  );
  const sourceDir = p.dirname(sourceFsPath);
  let replacements = 0;

  const rewriteHref = (rawHrefContent: string): string | null => {
    const spaceIdx = rawHrefContent.search(/\s+"/);
    const rawHref =
      spaceIdx >= 0 ? rawHrefContent.slice(0, spaceIdx) : rawHrefContent;
    const hrefLower = rawHref.toLowerCase();
    if (
      hrefLower.startsWith("http://") ||
      hrefLower.startsWith("https://") ||
      hrefLower.startsWith("mailto:") ||
      hrefLower.startsWith("data:") ||
      hrefLower.startsWith("#")
    ) {
      return null;
    }
    const anchorIdx = rawHref.indexOf("#");
    const hrefPath = anchorIdx >= 0 ? rawHref.slice(0, anchorIdx) : rawHref;
    const anchor = anchorIdx >= 0 ? rawHref.slice(anchorIdx) : "";
    if (!hrefPath) return null;

    let decoded = hrefPath;
    try {
      decoded = decodeURIComponent(hrefPath);
    } catch {
      /* keep raw */
    }
    // A root-absolute href is workspace-relative in every markdown renderer,
    // so resolving it against the source directory would never match.
    const resolved =
      decoded.startsWith("/") && workspacePath
        ? p.resolve(workspacePath, decoded.slice(1))
        : p.resolve(sourceDir, decoded);
    if (resolved.toLowerCase() !== oldTargetFsPath.toLowerCase()) return null;

    // Keep the href's original style: a root-absolute link stays
    // root-absolute rather than silently becoming a relative one.
    if (decoded.startsWith("/") && workspacePath) {
      const fromRoot = p
        .relative(workspacePath, newTargetFsPath)
        .replace(/\\/g, "/");
      if (!fromRoot.startsWith("..")) return `/${fromRoot}${anchor}`;
    }

    const newRel = p.relative(sourceDir, newTargetFsPath).replace(/\\/g, "/");
    const newHref = newRel.startsWith("..") ? newRel : `./${newRel}`;
    return `${newHref}${anchor}`;
  };

  // Links written as code (inline spans, fences) are examples, not references.
  const updatedContent = rewriteOutsideCode(content, (text) => {
    let updated = text.replace(
      MARKDOWN_LINK_REGEX,
      (match, linkPart: string, rawHrefContent: string) => {
        const spaceIdx = rawHrefContent.search(/\s+"/);
        const titlePart = spaceIdx >= 0 ? rawHrefContent.slice(spaceIdx) : "";
        const newHref = rewriteHref(rawHrefContent);
        if (newHref === null) return match;
        replacements++;
        return `${linkPart}(${newHref}${titlePart})`;
      },
    );

    updated = updated.replace(
      MARKDOWN_LINK_ANGLE_REGEX,
      (match, prefix: string, rawHrefContent: string, suffix: string) => {
        const newHref = rewriteHref(rawHrefContent);
        if (newHref === null) return match;
        replacements++;
        return `${prefix}${newHref}${suffix}`;
      },
    );

    updated = updated.replace(
      IMG_SRC_REGEX,
      (match, prefix: string, rawHrefContent: string, suffix: string) => {
        const newHref = rewriteHref(rawHrefContent);
        if (newHref === null) return match;
        replacements++;
        return `${prefix}${newHref}${suffix}`;
      },
    );

    updated = updated.replace(
      A_HREF_REGEX,
      (match, prefix: string, rawHrefContent: string, suffix: string) => {
        const newHref = rewriteHref(rawHrefContent);
        if (newHref === null) return match;
        replacements++;
        return `${prefix}${newHref}${suffix}`;
      },
    );

    // Reference-style definitions carry the only URL for every `[text][label]`
    // usage in the file, so missing them leaves all of those links broken.
    updated = updated.replace(
      REF_DEF_REGEX,
      (match, prefix: string, dest: string, rest: string) => {
        const wrapped = dest.startsWith("<") && dest.endsWith(">");
        const inner = wrapped ? dest.slice(1, -1) : dest;
        const newHref = rewriteHref(inner);
        if (newHref === null) return match;
        replacements++;
        return `${prefix}${wrapped ? `<${newHref}>` : newHref}${rest}`;
      },
    );

    return updated;
  });

  return { content: updatedContent, replacements };
}
