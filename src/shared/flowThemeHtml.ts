/**
 * Server-side rendering of the Flow theme into a webview's HTML, so the first
 * paint is already themed. The webview then takes over via flowTheme.ts.
 */
import { toFlowThemePreset, type FlowThemeMode } from "./flowThemePresets";

export type { FlowThemeMode };

export type FlowThemeName = "light" | "dark";

/** Narrows anything (including untrusted strings) to the two-state theme union. */
export function toFlowTheme(value: unknown): FlowThemeName {
  return value === "dark" ? "dark" : "light";
}

/** True for a valid persisted `flow.theme` mode value. */
export function isFlowThemeMode(value: unknown): value is FlowThemeMode {
  return value === "light" || value === "evening" || value === "dark";
}

/** Narrows anything (including untrusted strings); unknown means "light". */
export function toFlowThemeMode(value: unknown): FlowThemeMode {
  return isFlowThemeMode(value) ? value : "light";
}

/** The theme the UI chrome renders in for a mode (Evening is dark chrome). */
export function chromeThemeFor(mode: FlowThemeMode): FlowThemeName {
  return mode === "light" ? "light" : "dark";
}

/** The theme editable content renders in for a mode (Evening is light content). */
export function contentThemeFor(mode: FlowThemeMode): FlowThemeName {
  return mode === "dark" ? "dark" : "light";
}

/** Attributes for the `<html>` element: lang, chrome theme, preset, mode and color-scheme. */
export function flowHtmlAttrs(
  theme: unknown,
  preset: unknown = "flow",
): string {
  const mode = toFlowThemeMode(theme);
  const chrome = chromeThemeFor(mode);
  return `lang="en" data-theme="${chrome}" data-theme-preset="${toFlowThemePreset(preset)}" data-flow-mode="${mode}" style="color-scheme:${chrome}"`;
}

/** Chrome `data-theme`, `data-theme-preset` and `data-flow-mode` attributes for `<body>`. */
export function flowBodyThemeAttr(
  theme: unknown,
  preset: unknown = "flow",
): string {
  const mode = toFlowThemeMode(theme);
  return `data-theme="${chromeThemeFor(mode)}" data-theme-preset="${toFlowThemePreset(preset)}" data-flow-mode="${mode}"`;
}

export type ThemeSource = "vscode" | "flow";

/** Narrows anything to the theme-source union; unknown values mean "vscode". */
export function toThemeSource(value: unknown): ThemeSource {
  return value === "flow" ? "flow" : "vscode";
}

/**
 * `data-theme-source="vscode"` (empty for "flow") for `<html>` and `<body>`.
 * It switches the semantic tokens onto the --vscode-* variables
 * (`themes/vscode.css`); `data-theme` still carries light/dark.
 */
export function themeSourceAttr(source: unknown): string {
  return toThemeSource(source) === "vscode"
    ? ' data-theme-source="vscode"'
    : "";
}
