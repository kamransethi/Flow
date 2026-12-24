/**
 * Curated Mermaid presets (`mermaidColorScheme`: minimal, elegant,
 * contemporary, blueprint). Each is a flat `base` theme: no drop shadow, no
 * gradient, thin strokes, and a restrained palette with no pastel fills. A
 * light and a dark palette per preset, declared as `--mermaid-*` tokens in
 * shared/themes/mermaid-presets.css (the Flow theme picks which applies).
 */

export interface MermaidPalette {
  bg: string;
  fg: string;
  muted: string;
  surface: string;
  subtle: string;
  border: string;
  accent: string;
  danger: string;
  success: string;
  inverse: string;
}

export const MERMAID_PRESETS = [
  "minimal",
  "elegant",
  "contemporary",
  "blueprint",
] as const;

export type MermaidPreset = (typeof MERMAID_PRESETS)[number];

export function isMermaidPreset(value: string): value is MermaidPreset {
  return (MERMAID_PRESETS as readonly string[]).includes(value);
}

/** Thin, even strokes on nodes, clusters and links. */
export const MERMAID_PRESET_CSS = [
  ".node rect, .node polygon, .node circle, .node ellipse, .node path { stroke-width: 1px; }",
  ".cluster rect { stroke-width: 1px; }",
  ".flowchart-link, .messageLine0, .messageLine1, .relation { stroke-width: 1.25px; }",
].join(" ");
