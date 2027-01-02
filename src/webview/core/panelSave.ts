/** Shared save status labels used by every Flow diagram/drawing panel header. */
export type PanelSaveState =
  "clean" | "dirty" | "saving" | "conflict" | "error";

export const PANEL_SAVE_TAGS: Record<PanelSaveState, string> = {
  clean: "Saved",
  dirty: "Unsaved",
  saving: "Saving\u2026",
  conflict: "Conflict",
  error: "Save failed",
};

export function panelSaveTag(state: PanelSaveState): string {
  return PANEL_SAVE_TAGS[state];
}
