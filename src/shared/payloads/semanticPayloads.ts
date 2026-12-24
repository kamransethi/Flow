/**
 * Semantic index messages of the Settings → Index page (spec 165 part B).
 * Spread into `MessageType` through panelPayloads.ts.
 */

import type { SemanticIndexStatus } from "../semanticModel";

export const SEMANTIC_MESSAGE_TYPES = {
  SETTINGS_SEMANTIC_GET_STATUS: "semantic.getStatus",
  SETTINGS_SEMANTIC_STATUS: "semantic.status",
  SETTINGS_SEMANTIC_REBUILD: "semantic.rebuild",
  SETTINGS_SEMANTIC_DELETE: "semantic.delete",
  SETTINGS_SEMANTIC_OPEN_FOLDER: "semantic.openFolder",
} as const;

export type SemanticWebviewToHostPayloads = {
  [SEMANTIC_MESSAGE_TYPES.SETTINGS_SEMANTIC_GET_STATUS]: Record<string, never>;
  [SEMANTIC_MESSAGE_TYPES.SETTINGS_SEMANTIC_REBUILD]: Record<string, never>;
  [SEMANTIC_MESSAGE_TYPES.SETTINGS_SEMANTIC_DELETE]: Record<string, never>;
  [SEMANTIC_MESSAGE_TYPES.SETTINGS_SEMANTIC_OPEN_FOLDER]: Record<string, never>;
};

export type SemanticHostToWebviewPayloads = {
  [SEMANTIC_MESSAGE_TYPES.SETTINGS_SEMANTIC_STATUS]: SemanticIndexStatus;
};
