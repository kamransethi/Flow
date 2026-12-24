/**
 * Named text-colour palette (content review C-08, decision 7).
 *
 * These hex values are FILE DATA, not UI styling: a coloured span is saved as
 * `<span style="color: #hex">` so other Markdown tools still show a colour.
 * The editor never paints these hexes directly; it maps a known hex to its
 * name and renders `var(--text-color-<name>)` (themes/flow-*.css), so text
 * adapts to the dark theme. Unknown hex values render as written.
 */

export const TEXT_COLOR_NAMES = [
  "gray",
  "brown",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
  "pink",
  "red",
] as const;

export type TextColorName = (typeof TEXT_COLOR_NAMES)[number];

/**
 * Hex written to the file for each name. Each equals the name's Flow light
 * value (`--text-color-<name>` in themes/flow-light.css), at least 4.5:1 on
 * the light page.
 */
export const TEXT_COLOR_FILE_HEX: Readonly<Record<TextColorName, string>> = {
  gray: "#6F6E69",
  brown: "#8B5E3C",
  orange: "#C2410C",
  yellow: "#A16207",
  green: "#15803D",
  blue: "#1D4ED8",
  purple: "#7E22CE",
  pink: "#BE185D",
  red: "#B91C1C",
};

/** The 32 Material swatches the picker offered before the named palette. */
const LEGACY_TEXT_COLOR_HEX: Readonly<
  Record<TextColorName, readonly string[]>
> = {
  gray: [],
  brown: [],
  red: ["#EF5350", "#F44336", "#E53935", "#D32F2F"],
  pink: ["#EC407A", "#E91E63", "#D81B60", "#C2185B"],
  purple: ["#AB47BC", "#9C27B0", "#8E24AA", "#7B1FA2"],
  blue: ["#42A5F5", "#2196F3", "#1E88E5", "#1976D2"],
  // Teal has no name of its own; green is the nearest hue.
  green: [
    "#26A69A",
    "#009688",
    "#00897B",
    "#00796B",
    "#66BB6A",
    "#4CAF50",
    "#43A047",
    "#388E3C",
  ],
  // Amber reads as yellow.
  yellow: ["#FFCA28", "#FFC107", "#FFB300", "#FFA000"],
  orange: ["#FFA726", "#FF9800", "#FB8C00", "#F57C00"],
};

const NAME_BY_HEX: ReadonlyMap<string, TextColorName> = new Map(
  TEXT_COLOR_NAMES.flatMap((name) =>
    [TEXT_COLOR_FILE_HEX[name], ...LEGACY_TEXT_COLOR_HEX[name]].map(
      (hex) => [hex.toLowerCase(), name] as const,
    ),
  ),
);

/** The palette name for a known hex (case-insensitive), else null. */
export function textColorNameForHex(
  value: string | null | undefined,
): TextColorName | null {
  if (!value) return null;
  return NAME_BY_HEX.get(value.trim().toLowerCase()) ?? null;
}
