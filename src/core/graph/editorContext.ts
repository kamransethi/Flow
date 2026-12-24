/**
 * The editor-context state file (spec 140, ADR 0016): what the active Flow
 * editor reports about itself, written by the extension host and read by the
 * `flow_get_editor_context` LM tool and MCP tool. A Flow custom editor has no
 * `activeTextEditor`, and the MCP server is a separate process, so a small
 * file in the Flow workspace dir is the shared channel.
 *
 * vscode-free (lint:arch core-graph-boundary): the MCP server imports it.
 */

import * as fs from "fs";
import * as path from "path";
import type { GraphSnapshot } from "./types";
import {
  getLocalStateRoot,
  resolveWorkspaceDirUnder,
  getWorkspaceStorageDir,
} from "./storagePaths";
import { getNeighbourhood } from "./queries/neighbourhood";

export const EDITOR_CONTEXT_FILE = "editor-context.json";

/**
 * Older state is ignored: a crashed window must not look like an open editor.
 * Minutes, not hours (spec 153 B5); the file is removed when the editor closes.
 */
export const EDITOR_CONTEXT_MAX_AGE_MS = 30 * 60 * 1000;

/** Most neighbours returned with the context. */
const NEIGHBOUR_LIMIT = 20;

export interface EditorContextState {
  version: 1;
  /** ISO timestamp the host wrote; readers reject stale state. */
  updatedAt: string;
  /** Absolute path of the active Flow document. */
  file: string;
  headingPath: string[];
  /** 1-based line of the cursor. */
  cursorLine: number;
  selection?: { text: string; startLine: number; endLine: number };
  /** Markdown of the block holding the selection. */
  block?: string;
}

export const NO_EDITOR_MESSAGE =
  "There is no active Flow editor. Open a Markdown file in Flow and select " +
  "something, then ask again.";

/**
 * Under the machine-local state root, not `~/Documents` (OneDrive-synced on
 * many laptops): the file holds the selected text (spec 153 B5).
 */
export function editorContextPath(workspacePath: string): string {
  return path.join(
    resolveWorkspaceDirUnder(
      path.join(getLocalStateRoot(), "editor-context"),
      workspacePath,
    ),
    EDITOR_CONTEXT_FILE,
  );
}

/** Where versions before spec 153 B5 wrote it; removed on clear. */
export function legacyEditorContextPath(workspacePath: string): string {
  return path.join(getWorkspaceStorageDir(workspacePath), EDITOR_CONTEXT_FILE);
}

/** The state when present, well-formed and fresh; otherwise null. Never throws. */
export function readEditorContextState(
  workspacePath: string,
  now: number = Date.now(),
): EditorContextState | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(
      fs.readFileSync(editorContextPath(workspacePath), "utf8"),
    );
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const state = parsed as Partial<EditorContextState>;
  if (typeof state.file !== "string" || typeof state.updatedAt !== "string") {
    return null;
  }
  const written = Date.parse(state.updatedAt);
  if (!Number.isFinite(written) || now - written > EDITOR_CONTEXT_MAX_AGE_MS) {
    return null;
  }
  return state as EditorContextState;
}

/**
 * The tool result: the active doc, selection, heading path, cursor line and
 * 1-hop neighbours from the graph (empty when the doc is not indexed yet).
 */
export function buildEditorContextResult(
  workspacePath: string,
  state: EditorContextState | null,
  graph: GraphSnapshot | null,
): unknown {
  if (!state) return { active: false, message: NO_EDITOR_MESSAGE };
  const relative = path.relative(workspacePath, state.file);
  const inside = relative !== "" && !relative.startsWith("..");
  const docPath = (inside ? relative : state.file).split(path.sep).join("/");
  let neighbours: unknown[] = [];
  if (graph && inside) {
    const hood = getNeighbourhood(graph, {
      doc: docPath,
      depth: 1,
      limit: NEIGHBOUR_LIMIT,
    }) as { found?: boolean; results?: unknown[] };
    if (hood.found) neighbours = hood.results ?? [];
  }
  return {
    active: true,
    file: state.file,
    path: docPath,
    headingPath: state.headingPath ?? [],
    cursorLine: state.cursorLine,
    ...(state.selection ? { selection: state.selection } : {}),
    ...(state.block ? { block: state.block } : {}),
    updatedAt: state.updatedAt,
    neighbours,
  };
}
