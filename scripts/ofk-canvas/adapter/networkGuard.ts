// Belt and braces under the CSP: the canvas never talks to anything but its own origin.

/** True for data:, blob:, relative and same-origin URLs; false for any other origin or scheme. */
export function isLocalUrl(url: string, baseHref: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url, baseHref);
  } catch {
    return false;
  }
  if (parsed.protocol === "data:" || parsed.protocol === "blob:") return true;
  return parsed.origin === new URL(baseHref).origin;
}
