import { parseFrontmatter } from "./frontmatterUtils";

/**
 * Frontmatter key controlling page view and page-view export.
 * Page view is ON by default (Kamran hand-test, 2026-12-29: a long
 * document such as README must open paginated with no setup); only an
 * explicit `page-view: false` opts a document out. Opening a document
 * never writes the key.
 */
export const PAGE_VIEW_FRONTMATTER_KEY = "page-view";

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
