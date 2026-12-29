import { parseFrontmatter } from "./frontmatterUtils";

/** Frontmatter key that opts a document into page view and page-view export. */
export const PAGE_VIEW_FRONTMATTER_KEY = "page-view";

export function isPageViewEnabled(
  data: Record<string, unknown> | null | undefined,
): boolean {
  const value = data?.[PAGE_VIEW_FRONTMATTER_KEY];
  return (
    value === true || (typeof value === "string" && value.trim() === "true")
  );
}

/** Reads `page-view: true` from a raw YAML frontmatter block (without fences). */
export function isPageViewYaml(yaml: string | null | undefined): boolean {
  if (!yaml || !yaml.trim()) return false;
  return isPageViewEnabled(parseFrontmatter(`---\n${yaml}\n---\n`));
}
