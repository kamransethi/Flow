/** Pure helpers for a new `.openflow.json` canvas beside a note (spec 249). */

const ILLEGAL_NAME = /[\\/:*?"<>|#[\]]/;
const WINDOWS_RESERVED_NAME =
  /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i;

function hasControlCharacter(value: string): boolean {
  return [...value].some((ch) => ch.charCodeAt(0) < 32);
}

export function normalizeCanvasName(raw: string): string {
  return raw
    .trim()
    .replace(/(?:\.openflow)?\.json$/i, "")
    .trim();
}

export function canvasNameError(raw: string): string | undefined {
  const base = normalizeCanvasName(raw);
  if (!base || base === "." || base === "..") return "Enter a file name";
  if (
    ILLEGAL_NAME.test(base) ||
    /[()]/.test(base) ||
    hasControlCharacter(base)
  ) {
    return 'Use a name without \\ / : * ? " < > | # [ ] ( )';
  }
  if (WINDOWS_RESERVED_NAME.test(base)) {
    return "That name is reserved on Windows";
  }
  if (/[. ]$/.test(base)) return "Name cannot end with a dot";
  if (base.length > 120) return "Use a shorter name";
  return undefined;
}

export function canvasFileName(base: string): string {
  return `${base}.openflow.json`;
}

/** `diagram` -> `diagram-2`, `diagram-2` -> `diagram-3`. */
export function suggestedCanvasName(base: string): string {
  const match = /^(.*)-(\d+)$/.exec(base);
  if (match) return `${match[1]}-${Number(match[2]) + 1}`;
  return `${base}-2`;
}

/** Standalone image-syntax embed understood by documentRenderer/openflow. */
export function openflowCanvasEmbedMarkdown(
  name: string,
  relativePath: string,
): string {
  const alt = name.replace(/[[\]()]/g, "");
  return `![${alt}](${relativePath})`;
}
