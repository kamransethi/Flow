/**
 * Messages between the OpenFlowKit canvas webview (dist/ofk-canvas, built from
 * scripts/ofk-canvas) and the extension host (spec 174). The wire strings are
 * fixed by the canvas bundle, which cannot import from src/. Spread into
 * `MessageType` and the payload maps via `panelPayloads.ts`.
 */

export const OFK_CANVAS_MESSAGE_TYPES = {
  /** Canvas -> host: ready to receive its document. */
  OFK_CANVAS_READY: "OFK_CANVAS_READY",
  /** Host -> canvas: open this document (blank text = new empty document). */
  OFK_CANVAS_LOAD: "OFK_CANVAS_LOAD",
  /** Canvas -> host: the canonical document text changed (marks the file dirty). */
  OFK_CANVAS_CHANGED: "OFK_CANVAS_CHANGED",
  /** Host -> canvas: replace the document in place (revert, external edit). */
  OFK_CANVAS_REPLACE: "OFK_CANVAS_REPLACE",
  /** Host -> canvas: run an agent bridge request. */
  OFK_CANVAS_AGENT_REQUEST: "OFK_CANVAS_AGENT_REQUEST",
  /** Canvas -> host: the result of an agent bridge request. */
  OFK_CANVAS_AGENT_RESULT: "OFK_CANVAS_AGENT_RESULT",
  /** Canvas -> host: announces the open document to the agent bridge. */
  OFK_CANVAS_AGENT_HELLO: "OFK_CANVAS_AGENT_HELLO",
  /** Injected Flow chrome -> host: write the fence canvas back into its note. */
  OFK_CANVAS_APPLY_TO_NOTE: "OFK_CANVAS_APPLY_TO_NOTE",
  /** Injected Flow chrome -> host: explicit Save button / Cmd/Ctrl+S. */
  OFK_CANVAS_SAVE: "OFK_CANVAS_SAVE",
  /** Host -> injected Flow chrome: the file was saved, clear dirty. */
  OFK_CANVAS_SAVED: "OFK_CANVAS_SAVED",
} as const;

/** An agent bridge request; `id` correlates the result. */
export interface OfkCanvasBridgeRequest {
  readonly id: string;
  readonly [key: string]: unknown;
}

/** The canvas's answer to an `OfkCanvasBridgeRequest`. */
export interface OfkCanvasBridgeResult {
  readonly id: string;
  readonly ok: boolean;
  readonly output?: unknown;
  readonly error?: string;
}

export type OfkCanvasWebviewToHostPayloads = {
  [OFK_CANVAS_MESSAGE_TYPES.OFK_CANVAS_READY]: Record<string, never>;
  [OFK_CANVAS_MESSAGE_TYPES.OFK_CANVAS_CHANGED]: { text: string };
  [OFK_CANVAS_MESSAGE_TYPES.OFK_CANVAS_AGENT_RESULT]: {
    result: OfkCanvasBridgeResult;
  };
  [OFK_CANVAS_MESSAGE_TYPES.OFK_CANVAS_AGENT_HELLO]: { document: unknown };
  [OFK_CANVAS_MESSAGE_TYPES.OFK_CANVAS_APPLY_TO_NOTE]: Record<string, never>;
  [OFK_CANVAS_MESSAGE_TYPES.OFK_CANVAS_SAVE]: Record<string, never>;
};

export type OfkCanvasHostToWebviewPayloads = {
  [OFK_CANVAS_MESSAGE_TYPES.OFK_CANVAS_LOAD]: {
    text: string;
    theme: "light" | "dark";
  };
  [OFK_CANVAS_MESSAGE_TYPES.OFK_CANVAS_REPLACE]: { text: string };
  [OFK_CANVAS_MESSAGE_TYPES.OFK_CANVAS_AGENT_REQUEST]: {
    request: OfkCanvasBridgeRequest;
  };
  [OFK_CANVAS_MESSAGE_TYPES.OFK_CANVAS_SAVED]: {
    ok?: boolean;
    error?: string;
  };
};
