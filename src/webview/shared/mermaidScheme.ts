/**
 * The Mermaid colour scheme setting (`mermaidColorScheme`) as the webview
 * holds it. Kept apart from the Mermaid extension so the settings hub can
 * apply it without loading the Mermaid library.
 */

export type MermaidColorScheme =
  | "default"
  | "flow"
  | "neutral"
  | "forest"
  | "minimal"
  | "elegant"
  | "contemporary"
  | "blueprint";

const MERMAID_SCHEMES: readonly MermaidColorScheme[] = [
  "default",
  "flow",
  "neutral",
  "forest",
  "minimal",
  "elegant",
  "contemporary",
  "blueprint",
];

/** Fired on `window` after the `mermaidColorScheme` setting changes. */
export const MERMAID_SCHEME_EVENT = "flow-mermaid-scheme-change";

/**
 * The `mermaidColorScheme` setting as the webview applies it
 * (`data-mermaid-color-scheme` on `<html>`, set by `webviewSettings.ts`).
 */
export function getMermaidColorScheme(): MermaidColorScheme {
  const value = document.documentElement.dataset.mermaidColorScheme;
  return MERMAID_SCHEMES.find((scheme) => scheme === value) ?? "default";
}
