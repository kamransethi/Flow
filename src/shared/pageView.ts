import { parseFrontmatter } from "./frontmatterUtils";

/**
 * Frontmatter key controlling page view and page-view export.
 * Page view is ON by default (Kamran hand-test, 2026-12-29: a long
 * document such as README must open paginated with no setup); only an
 * explicit `page-view: false` opts a document out. Opening a document
 * never writes the key.
 */
export const PAGE_VIEW_FRONTMATTER_KEY = "page-view";

/**
 * Portable page-break token (Pandoc/LaTeX convention, Kamran 2026-12-29):
 * a paragraph containing only `\newpage` starts a new page. `---`/`***`
 * are ordinary thematic dividers in Page view (presentation mode still
 * splits slides on them).
 */
export const PAGE_BREAK_TOKEN = "\\newpage";

export function isPageBreakText(text: string): boolean {
  return text.trim() === PAGE_BREAK_TOKEN;
}

/** Structural shape shared by PM nodes and PM-JSON nodes. */
export interface PageBreakNodeLike {
  type?: string;
  text?: string;
  marks?: unknown[];
  content?: PageBreakNodeLike[];
}

/** True for a top-level paragraph whose only content is the token. */
export function isPageBreakNode(node: PageBreakNodeLike): boolean {
  if (node.type !== "paragraph" || !node.content?.length) return false;
  let text = "";
  for (const child of node.content) {
    if (child.type !== "text" || (child.marks && child.marks.length > 0)) {
      return false;
    }
    text += child.text ?? "";
  }
  return isPageBreakText(text);
}

export function isPageViewEnabled(
  data: Record<string, unknown> | null | undefined,
): boolean {
  const value = data?.[PAGE_VIEW_FRONTMATTER_KEY];
  return !(
    value === false ||
    (typeof value === "string" && value.trim().toLowerCase() === "false")
  );
}

/** Reads the page-view switch from a raw YAML frontmatter block (without fences). No frontmatter means the default: on. */
export function isPageViewYaml(yaml: string | null | undefined): boolean {
  if (!yaml || !yaml.trim()) return true;
  return isPageViewEnabled(parseFrontmatter(`---\n${yaml}\n---\n`));
}
