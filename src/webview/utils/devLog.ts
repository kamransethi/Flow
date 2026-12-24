/**
 * Developer-mode gated logging utility.
 *
 * When debug mode is off, all debug logging is suppressed. Errors and
 * warnings always log regardless of the setting.
 *
 * Spec 105 (webview-architecture-consolidation) User Story 4: this used to
 * read `window.flowDeveloperMode` directly. `devLog` is a dependency-free
 * leaf utility usable before `EditorState` exists (e.g. early bootstrap
 * logging), so rather than threading `EditorState` through every call site,
 * it keeps a private module-level flag that `webviewSettings.ts` updates
 * via `setDevModeFlag` (same pattern as `setPasteSettings`/
 * `setSpellCheckEnabled` elsewhere in the webview) — `EditorState.settings.
 * developerMode` remains the canonical value; this is a mirror for this one
 * leaf consumer.
 *
 * @module devLog
 */

let _devModeEnabled = true;

/** Called by webviewSettings.ts to keep devLog's gate in sync. */
export function setDevModeFlag(enabled: boolean): void {
  _devModeEnabled = enabled;
}

function isDevMode(): boolean {
  return _devModeEnabled;
}

/** Debug-level log — suppressed when Developer Mode is off. */
export function devLog(...args: unknown[]): void {
  if (isDevMode()) {
    console.log(...args);
  }
}
