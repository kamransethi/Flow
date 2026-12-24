const SEPARATOR = " \u2014 ";

/**
 * Splits a host tab title such as "Drawing — notes.md" into the panel name and
 * the muted file name shown by PanelShell. A title without a separator has no
 * file name.
 */
export function splitPanelTitle(
  raw: string | undefined,
  fallback: string,
): { title: string; fileName?: string } {
  const text = raw?.trim();
  if (!text) return { title: fallback };
  const at = text.indexOf(SEPARATOR);
  if (at <= 0) return { title: text };
  const fileName = text.slice(at + SEPARATOR.length).trim();
  return { title: text.slice(0, at), fileName: fileName || undefined };
}

/** `platform-strategy-review.pptx` -> `Platform Strategy Review`. */
export function deriveDocTitle(fileName: string): string {
  const stem = String(fileName ?? "")
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!stem) return "Document";
  return stem
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
