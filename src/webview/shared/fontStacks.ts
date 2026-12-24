/**
 * Font-family CSS stacks for the fonts offered in Settings → Editor
 * (`fontHeading`/`fontBody`/`fontCode`).
 *
 * Spec 105 (webview-architecture-consolidation) User Story 5: this map was
 * previously duplicated verbatim in `webviewSettings.ts` (main editor) and
 * `spreadsheet-panel/index.tsx` (spreadsheet panel bootstrap) — kept here as
 * the single source both import.
 */

/** Flow default UI stack; keep identical to `--font-stack-sans` in tokens/scales.css. */
export const UI_FONT_STACK =
  "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, Roboto, 'Helvetica Neue', Arial, sans-serif";

/** Flow default code stack; keep identical to `--font-stack-mono` in tokens/scales.css. */
export const CODE_FONT_STACK =
  "'IBM Plex Mono', ui-monospace, 'SF Mono', Menlo, Consolas, 'Cascadia Mono', 'DejaVu Sans Mono', monospace";

export const FONT_STACKS: Record<string, string> = {
  "Segoe UI": "'Segoe UI', system-ui, sans-serif",
  "Arial Nova": "'Arial Nova', Arial, sans-serif",
  Inter: UI_FONT_STACK,
  "Helvetica Neue": "'Helvetica Neue', Helvetica, sans-serif",
  Georgia: "'Georgia', serif",
  Cambria: "'Cambria', serif",
  "Palatino Linotype": "'Palatino Linotype', 'Book Antiqua', Palatino, serif",
  Charter: "'Charter', 'Bitstream Charter', serif",
  Consolas: "'Consolas', monospace",
  "Cascadia Code": "'Cascadia Code', 'Cascadia Mono', monospace",
  "Fira Code": "'Fira Code', 'Fira Mono', monospace",
  "IBM Plex Mono": CODE_FONT_STACK,
};
