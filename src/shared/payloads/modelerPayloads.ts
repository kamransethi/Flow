/** Generic diagram modeler messages with a format discriminator (spec 196). */

import type { DiagramFormatId } from "../diagramRegistry.generated";
import type { DiagramFenceOrigin } from "../diagramFenceOrigin";

export const MODELER_MESSAGE_TYPES = {
  /** Main editor → host: open a block modeler panel. */
  MODELER_OPEN: "modelerOpen",
  /** Host → main editor: the block modeler saved content + SVG. */
  MODELER_SAVED: "modelerSaved",
  /** Block panel → host: Apply to note. */
  MODELER_PANEL_SAVE: "modelerPanelSave",
  /** Block panel → host: Cancel. */
  MODELER_PANEL_CANCEL: "modelerPanelCancel",
  /** Host → block panel: whether Apply to note reached the note. */
  MODELER_PANEL_SAVE_RESULT: "modelerPanelSaveResult",
  /** File editor webview → host: the document changed. */
  MODELER_DOCUMENT_CHANGED: "modelerDocumentChanged",
  /** File editor webview → host: Save button / Cmd/Ctrl+S writes the file. */
  MODELER_DOCUMENT_SAVE: "modelerDocumentSave",
  /** Host → file editor webview: whether the file save succeeded. */
  MODELER_DOCUMENT_SAVE_RESULT: "modelerDocumentSaveResult",
  /** Host → file editor webview: the file changed elsewhere. */
  MODELER_DOCUMENT_UPDATE: "modelerDocumentUpdate",
  /** Main editor → host: ask for a derived preview. */
  MODELER_PREVIEW_REQUEST: "modelerPreviewRequest",
  /** Host → main editor: render this content off-screen with the modeler bundle. */
  MODELER_RENDER_PREVIEW: "modelerRenderPreview",
  /** Main editor → host: off-screen render result. */
  MODELER_PANEL_PREVIEW: "modelerPanelPreview",
  /** Host → main editor: derived preview asset ready. */
  MODELER_PREVIEW_GENERATED: "modelerPreviewGenerated",
} as const;

export type ModelerWebviewToHostPayloads = {
  [MODELER_MESSAGE_TYPES.MODELER_OPEN]: {
    format: DiagramFormatId;
    requestId: string;
    content: string;
    /** Inline fence location; absent only for non-note callers. */
    origin?: DiagramFenceOrigin;
  };
  [MODELER_MESSAGE_TYPES.MODELER_PANEL_SAVE]: {
    format: DiagramFormatId;
    requestId: string;
    content: string;
    svg: string;
  };
  [MODELER_MESSAGE_TYPES.MODELER_PANEL_CANCEL]: { format: DiagramFormatId };
  [MODELER_MESSAGE_TYPES.MODELER_DOCUMENT_CHANGED]: {
    format: DiagramFormatId;
    content: string;
  };
  [MODELER_MESSAGE_TYPES.MODELER_DOCUMENT_SAVE]: {
    format: DiagramFormatId;
    requestId: string;
    content: string;
  };
  [MODELER_MESSAGE_TYPES.MODELER_PREVIEW_REQUEST]: {
    format: DiagramFormatId;
    requestId: string;
    content: string;
  };
  [MODELER_MESSAGE_TYPES.MODELER_PANEL_PREVIEW]: {
    format: DiagramFormatId;
    requestId: string;
    svg: string;
    error?: string;
  };
};

export type ModelerHostToWebviewPayloads = {
  [MODELER_MESSAGE_TYPES.MODELER_SAVED]: {
    format: DiagramFormatId;
    requestId: string;
    content: string;
    svg: string;
  };
  [MODELER_MESSAGE_TYPES.MODELER_PANEL_SAVE_RESULT]: {
    format: DiagramFormatId;
    requestId: string;
    ok: boolean;
    error?: string;
  };
  [MODELER_MESSAGE_TYPES.MODELER_DOCUMENT_UPDATE]: {
    format: DiagramFormatId;
    content: string;
  };
  [MODELER_MESSAGE_TYPES.MODELER_DOCUMENT_SAVE_RESULT]: {
    format: DiagramFormatId;
    requestId: string;
    ok: boolean;
    error?: string;
  };
  [MODELER_MESSAGE_TYPES.MODELER_RENDER_PREVIEW]: {
    format: DiagramFormatId;
    requestId: string;
    content: string;
    scriptUri: string;
  };
  [MODELER_MESSAGE_TYPES.MODELER_PREVIEW_GENERATED]: {
    format: DiagramFormatId;
    requestId: string;
    svg: string;
  };
};
