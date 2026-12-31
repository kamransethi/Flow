/** Drawing (Excalidraw) panel save/cancel messages (spec 196). */

export const EXCALIDRAW_MESSAGE_TYPES = {
  /** Block panel -> host: Apply to note. */
  EXCALIDRAW_PANEL_SAVE: "excalidrawPanelSave",
  /** Block panel -> host: Cancel. */
  EXCALIDRAW_PANEL_CANCEL: "excalidrawPanelCancel",
  /** Host -> block panel: whether Apply to note reached the note. */
  EXCALIDRAW_PANEL_SAVE_RESULT: "excalidrawPanelSaveResult",
} as const;

export type ExcalidrawWebviewToHostPayloads = {
  [EXCALIDRAW_MESSAGE_TYPES.EXCALIDRAW_PANEL_SAVE]: {
    requestId: string;
    snapshot: string;
    svg?: string;
  };
  [EXCALIDRAW_MESSAGE_TYPES.EXCALIDRAW_PANEL_CANCEL]: Record<string, never>;
};

export type ExcalidrawHostToWebviewPayloads = {
  [EXCALIDRAW_MESSAGE_TYPES.EXCALIDRAW_PANEL_SAVE_RESULT]: {
    requestId?: string;
    ok: boolean;
    error?: string;
  };
};
