import type { ResolvedStyle } from "./types";
import { readGraphPalette } from "./palette";

/** Reads a resolved `--graph-*` token (themes/graph.css); canvas APIs can't parse `var()`. */
export function getCSSVar(name: string): string {
  return getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
}

export function getDefaultStyle(): ResolvedStyle {
  const palette = readGraphPalette(getCSSVar);
  return {
    background: getCSSVar("--graph-bg"),
    fontSize: 11,
    fontFamily: "Sans-Serif",
    lineColor: getCSSVar("--graph-link"),
    labelColor: palette.labelMuted,
    lineWidth: 0.4,
    particleWidth: 1.0,
    highlightedForeground: palette.active,
    node: {
      note: palette.note,
      placeholder: palette.missing,
      tag: palette.tag,
      attachment: palette.attachment,
      image: palette.image,
    },
    colorMode: "type",
    groups: [],
    palette,
  };
}
