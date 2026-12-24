/**
 * Writes and clears the editor-context state file (spec 140, ADR 0016) that
 * `flow_get_editor_context` reads. Stateless; the handler decides when.
 *
 * Writes are atomic (temp file + rename) so the MCP process never reads half
 * a file. They are synchronous on purpose: the file is a few KB, the handler
 * throttles it, and a synchronous write finishes before the next message.
 */

import * as fs from "fs";
import * as path from "path";
import {
  editorContextPath,
  legacyEditorContextPath,
  type EditorContextState,
} from "../core/graph/editorContext";
import { claimWorkspaceDir } from "../core/graph/storagePaths";

export type EditorContextInput = Omit<
  EditorContextState,
  "version" | "updatedAt"
>;

export async function writeEditorContextState(
  workspacePath: string,
  state: EditorContextInput,
): Promise<void> {
  const target = editorContextPath(workspacePath);
  const full: EditorContextState = {
    ...state,
    version: 1,
    updatedAt: new Date().toISOString(),
  };
  claimWorkspaceDir(path.dirname(target), workspacePath);
  const temp = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(full));
  fs.renameSync(temp, target);
}

export async function clearEditorContextState(
  workspacePath: string,
): Promise<void> {
  fs.rmSync(editorContextPath(workspacePath), { force: true });
  // Older versions wrote the selected text under ~/Documents (OneDrive-synced).
  fs.rmSync(legacyEditorContextPath(workspacePath), { force: true });
}
