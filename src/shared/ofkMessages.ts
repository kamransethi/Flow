/**
 * OpenFlowKit diagram messages (spec 168, contracts/messages-and-tools.md).
 * Spread into `MessageType` through payloads/panelPayloads.ts. Types only
 * import from the engine adapter; pure data, plain JSON.
 */

import type { OfkConversion, OfkRenderResult } from "./ofkTypes";

export type OfkRenderTheme = "light" | "dark";

export const OFK_MESSAGE_TYPES = {
  OFK_RENDER: "ofkRender",
  OFK_RENDERED: "ofkRendered",
  OFK_CONVERT_MERMAID: "ofkConvertMermaid",
  OFK_CONVERTED: "ofkConverted",
  OFK_TO_DRAWING: "ofkToDrawing",
  OFK_DRAWING_SCENE: "ofkDrawingScene",
  EDIT_OFK_SOURCE: "editOfkSource",
  OFK_EDIT_ON_CANVAS: "ofkEditOnCanvas",
  OFK_PANEL_READY: "ofkPanelReady",
  OFK_DOCUMENT_CHANGED: "ofkDocumentChanged",
  OFK_DOCUMENT_UPDATE: "ofkDocumentUpdate",
} as const;

const T = OFK_MESSAGE_TYPES;

export type OfkWebviewToHostPayloads = {
  [T.OFK_RENDER]: {
    requestId: string;
    source: string;
    view: string | null;
    theme: OfkRenderTheme;
  };
  [T.OFK_CONVERT_MERMAID]: { requestId: string; source: string };
  [T.OFK_TO_DRAWING]: {
    requestId: string;
    source: string;
    view: string | null;
  };
  [T.EDIT_OFK_SOURCE]: { code: string };
  [T.OFK_EDIT_ON_CANVAS]: { code: string };
  [T.OFK_PANEL_READY]: Record<string, never>;
  [T.OFK_DOCUMENT_CHANGED]: { text: string };
};

export type OfkHostToWebviewPayloads = {
  [T.OFK_RENDERED]: { requestId: string; result: OfkRenderResult };
  [T.OFK_CONVERTED]: { requestId: string; conversion: OfkConversion };
  [T.OFK_DRAWING_SCENE]: {
    requestId: string;
    scene: string | null;
    error?: string;
  };
  [T.OFK_DOCUMENT_UPDATE]: { text: string };
};
