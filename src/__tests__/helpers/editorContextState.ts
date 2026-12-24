/**
 * The editor-context state file contract (spec 140 AC8), shared by the writer,
 * LM tool and MCP tool tests. File: <Flow workspace dir>/editor-context.json.
 */
import * as fs from "fs";
import * as path from "path";

export const EDITOR_CONTEXT_FILE = "editor-context.json";

export interface EditorContextFileState {
  version: 1;
  /** ISO timestamp the host wrote; readers reject stale state. */
  updatedAt: string;
  /** Absolute path of the active Flow document. */
  file: string;
  headingPath: string[];
  cursorLine: number;
  selection?: { text: string; startLine: number; endLine: number };
  block?: string;
}

export function sampleState(
  ws: string,
  overrides: Partial<EditorContextFileState> = {},
): EditorContextFileState {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    file: path.join(ws, "roadmap.md"),
    headingPath: ["Roadmap", "Q3"],
    cursorLine: 6,
    selection: { text: "See [[q3-plan]]", startLine: 6, endLine: 6 },
    block: "See [[q3-plan]] and [[okrs]].",
    ...overrides,
  };
}

export function writeStateFile(flowDir: string, state: unknown): void {
  fs.mkdirSync(flowDir, { recursive: true });
  fs.writeFileSync(
    path.join(flowDir, EDITOR_CONTEXT_FILE),
    JSON.stringify(state),
  );
}
