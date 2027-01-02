/**
 * Shared text-diagram workbench messages (spec 276): inline fences and linked
 * text files use one explicit save model (dirty/saved state, conflict stop,
 * host-side write, Edit in IDE, conflict reload).
 */

export const TEXT_DIAGRAM_MESSAGE_TYPES = {
  /** Webview -> host: the source pane changed (live sync; not saved yet). */
  TEXT_DIAGRAM_CHANGED: "textDiagramChanged",
  /** Webview -> host: explicit Save / Apply to note (button or Cmd/Ctrl+S). */
  TEXT_DIAGRAM_SAVE: "textDiagramSave",
  /** Host -> webview: result of the explicit save. */
  TEXT_DIAGRAM_SAVED: "textDiagramSaved",
  /** Host -> webview: external or native-editor change to the source. */
  TEXT_DIAGRAM_DOCUMENT_UPDATE: "textDiagramDocumentUpdate",
  /** Webview -> host: open the source in the IDE text editor beside. */
  TEXT_DIAGRAM_OPEN_SOURCE: "textDiagramOpenSource",
  /** Webview -> host: reload the source from disk (linked file) or note. */
  TEXT_DIAGRAM_RELOAD: "textDiagramReload",
} as const;

export type TextDiagramWebviewToHostPayloads = {
  [TEXT_DIAGRAM_MESSAGE_TYPES.TEXT_DIAGRAM_CHANGED]: { text: string };
  [TEXT_DIAGRAM_MESSAGE_TYPES.TEXT_DIAGRAM_SAVE]: {
    text: string;
    /** Last saved file revision (external files). */
    expectedRevision?: string;
    /** Fence body the editor opened with (inline fences). */
    expectedSource?: string;
  };
  [TEXT_DIAGRAM_MESSAGE_TYPES.TEXT_DIAGRAM_OPEN_SOURCE]: Record<string, never>;
  [TEXT_DIAGRAM_MESSAGE_TYPES.TEXT_DIAGRAM_RELOAD]: Record<string, never>;
};

export interface TextDiagramSavedPayload {
  ok: boolean;
  revision?: string;
  savedText?: string;
  error?: string;
  conflict?: boolean;
}

export type TextDiagramHostToWebviewPayloads = {
  [TEXT_DIAGRAM_MESSAGE_TYPES.TEXT_DIAGRAM_SAVED]: TextDiagramSavedPayload;
  [TEXT_DIAGRAM_MESSAGE_TYPES.TEXT_DIAGRAM_DOCUMENT_UPDATE]: {
    text: string;
    revision?: string;
  };
};
