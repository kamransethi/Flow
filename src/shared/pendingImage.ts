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
  return markdown.split(token).join(finalSrc);
}

export function hasPendingImagePlaceholder(
  markdown: string,
  placeholderId: string,
): boolean {
  return markdown.includes(pendingImagePlaceholder(placeholderId));
}
