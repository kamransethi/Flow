/**
 * Placeholder link targets (spec 160 FR-014). A link whose target is one of
 * these words (case-insensitive, trimmed) is a placeholder, not a broken link.
 */

export const PLACEHOLDER_TARGETS: readonly string[] = [
  "tbd",
  "todo",
  "tba",
  "tk",
  "placeholder",
  "link",
  "link or email",
  "xxx",
  "...",
];

export function isPlaceholderTarget(target: string): boolean {
  return PLACEHOLDER_TARGETS.includes(target.trim().toLowerCase());
}
