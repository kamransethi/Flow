/**
 * Messages for creating a `.openflow.json` canvas beside the note that issued
 * the `ofk.canvas` slash/block/palette command (spec 251).
 */

export const OPENFLOW_CANVAS_CREATE_MESSAGE_TYPES = {
  /** Webview → host: prompt for a name, create a canvas beside documentPath and reply. */
  CREATE_OPENFLOW_CANVAS: "createOpenflowCanvas",
  /** Host → webview: the canvas file was created; insert its embed at the cursor. */
  OPENFLOW_CANVAS_CREATED: "openflowCanvasCreated",
} as const;

export type OpenflowCanvasCreateWebviewToHostPayloads = {
  [OPENFLOW_CANVAS_CREATE_MESSAGE_TYPES.CREATE_OPENFLOW_CANVAS]: {
    /** Absolute path of the Markdown note that issued the command. */
    documentPath: string;
    /** Echoed back on OPENFLOW_CANVAS_CREATED. */
    requestId: string;
  };
};

export type OpenflowCanvasCreateHostToWebviewPayloads = {
  [OPENFLOW_CANVAS_CREATE_MESSAGE_TYPES.OPENFLOW_CANVAS_CREATED]: {
    requestId: string;
    /** Path relative to the note, e.g. "./diagram.openflow.json". */
    relativePath: string;
    /** Canvas name without the suffix, used as the embed's alt text. */
    name: string;
  };
};
