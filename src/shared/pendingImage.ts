/**
 * Placeholder URL written to Markdown while an image upload is in flight
 * (spec 235 P0). Keeps base64 preview bytes out of TextDocument when a
 * retain-off tab is hidden; the host replaces the token with the final
 * relative path when SAVE_IMAGE completes.
 */

export const PENDING_IMAGE_PREFIX = "flow-pending-image:";

export function pendingImagePlaceholder(placeholderId: string): string {
  return `${PENDING_IMAGE_PREFIX}${placeholderId}`;
}

export function replacePendingImagePlaceholder(
  markdown: string,
  placeholderId: string,
  finalSrc: string,
): string {
  const token = pendingImagePlaceholder(placeholderId);
  // Match customImage renderMarkdown: whitespace destinations use <...>,
  // except inside an HTML src attribute where raw whitespace is valid.
  const destination = /\s/.test(finalSrc) ? `<${finalSrc}>` : finalSrc;
  const escapedHtmlSrc = finalSrc.replace(/"/g, "&quot;");
  const out = markdown.split(`src="${token}"`).join(`src="${escapedHtmlSrc}"`);
  return out.split(token).join(destination);
}

export function removePendingImagePlaceholder(
  markdown: string,
  placeholderId: string,
): string {
  const token = pendingImagePlaceholder(placeholderId);
  const escapedToken = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const image = new RegExp(
    `!\\[(?:\\\\.|[^\\]\\\\])*\\]\\(\\s*${escapedToken}\\s*\\)[ \\t]*\\n?|<img\\b[^>]*src="${escapedToken}"[^>]*>[ \\t]*\\n?`,
    "g",
  );
  return markdown.replace(image, "");
}

export function hasPendingImagePlaceholder(
  markdown: string,
  placeholderId: string,
): boolean {
  return markdown.includes(pendingImagePlaceholder(placeholderId));
}
