/**
 * Shared Markdown inline-link serialization: one destination and title rule
 * for the Link mark, local note links and table cells.
 */

export function markdownLinkDestination(href: string): string {
  if (href.startsWith("<") && href.endsWith(">")) return href;
  return /\s/.test(href) ? `<${href}>` : href;
}

export function renderMarkdownLink(
  label: string,
  href: string,
  title: string,
): string {
  const destination = markdownLinkDestination(href);
  if (!title) return `[${label}](${destination})`;
  const escapedTitle = title.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return `[${label}](${destination} "${escapedTitle}")`;
}

/**
 * Image-syntax fallback link: an unsupported `![alt](path)` is displayed as a
 * link, and saving writes the original image syntax back unchanged.
 */
export function renderMarkdownImageLink(
  label: string,
  href: string,
  title: string,
): string {
  const destination = markdownLinkDestination(href);
  const alt = label
    .replace(/\\/g, "\\\\")
    .replace(/\[/g, "\\[")
    .replace(/\]/g, "\\]");
  if (!title) return `![${alt}](${destination})`;
  const escapedTitle = title.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return `![${alt}](${destination} "${escapedTitle}")`;
}
