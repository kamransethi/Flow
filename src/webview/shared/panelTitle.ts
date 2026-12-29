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

/**
 * True when the muted filename adds no information beside the title: the
 * humanised title was derived from the filename stem (ADR 0042 title contract).
 */
export function fileNameRestatesTitle(
  title: string,
  fileName: string | undefined,
): boolean {
  const file = (fileName ?? "").trim();
  if (!file || !title.trim()) return false;
  const normalize = (value: string) =>
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const stem = file.replace(/\.[^.]+$/, "");
  return (
    normalize(deriveDocTitle(file)) === normalize(title) ||
    normalize(stem) === normalize(title)
  );
}
