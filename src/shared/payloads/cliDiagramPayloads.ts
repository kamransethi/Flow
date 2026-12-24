/** Registry-driven CLI diagram messages (fences, preview-first file editor). */

import type { CliDiagramRenderResult } from "../cliDiagramTypes";

export const CLI_DIAGRAM_MESSAGE_TYPES = {
  CLI_DIAGRAM_RENDER: "cliDiagramRender",
  CLI_DIAGRAM_RENDERED: "cliDiagramRendered",
  CLI_DIAGRAM_OPEN_DOCS: "cliDiagramOpenDocs",
  CLI_DIAGRAM_DOCUMENT_CHANGED: "cliDiagramDocumentChanged",
  CLI_DIAGRAM_DOCUMENT_UPDATE: "cliDiagramDocumentUpdate",
} as const;

export type CliDiagramWebviewToHostPayloads = {
  [CLI_DIAGRAM_MESSAGE_TYPES.CLI_DIAGRAM_RENDER]: {
    requestId: string;
    formatId: string;
    source: string;
    /** User asked to reload after a manual install: bypass the probe cache. */
    recheck?: boolean;
  };
  [CLI_DIAGRAM_MESSAGE_TYPES.CLI_DIAGRAM_OPEN_DOCS]: { formatId: string };
  [CLI_DIAGRAM_MESSAGE_TYPES.CLI_DIAGRAM_DOCUMENT_CHANGED]: { text: string };
};

export type CliDiagramHostToWebviewPayloads = {
  [CLI_DIAGRAM_MESSAGE_TYPES.CLI_DIAGRAM_RENDERED]: {
    requestId: string;
    result: CliDiagramRenderResult;
  };
  [CLI_DIAGRAM_MESSAGE_TYPES.CLI_DIAGRAM_DOCUMENT_UPDATE]: { text: string };
};
