/**
 * Reading the persisted graph (graph.json + search.json) from disk. Plain
 * Node `fs` — no vscode — so the MCP server and the host share it (ADR 0003).
 */

import fs from "fs";
import path from "path";
import type { GraphSnapshot, SearchBodies, SearchSnapshot } from "./types";
import { resolveGraphJsonPath, resolveSearchJsonPath } from "./storagePaths";

/** Parse graph.json. Throws an Error naming the path if it is missing or invalid. */
export function readGraphSnapshot(graphJsonPath: string): GraphSnapshot {
  try {
    return JSON.parse(fs.readFileSync(graphJsonPath, "utf-8")) as GraphSnapshot;
  } catch (err) {
    throw new Error(
      `Failed to read graph.json at ${graphJsonPath}: ${err instanceof Error ? err.message : String(err)}`,
      { cause: err },
    );
  }
}

/** Document bodies from search.json; `{}` when the file is missing or invalid. */
export function readSearchBodies(searchJsonPath: string): SearchBodies {
  try {
    if (!fs.existsSync(searchJsonPath)) return {};
    const json = JSON.parse(
      fs.readFileSync(searchJsonPath, "utf-8"),
    ) as Partial<SearchSnapshot>;
    const bodies: SearchBodies = {};
    for (const [docPath, data] of Object.entries(json.documents ?? {})) {
      bodies[docPath] = data.body ?? "";
    }
    return bodies;
  } catch {
    return {};
  }
}

export interface LoadedGraph {
  graph: GraphSnapshot;
  /** Read from search.json on first access, then cached (spec 172 C.2/C.3). */
  readonly bodies: SearchBodies;
}

export interface GraphFilePaths {
  graph: string;
  search: string;
}

function defaultPaths(workspacePath: string): GraphFilePaths {
  return {
    graph: resolveGraphJsonPath(workspacePath),
    search: resolveSearchJsonPath(workspacePath),
  };
}

function mtimeOf(filePath: string): number {
  try {
    return fs.statSync(filePath).mtimeMs;
  } catch {
    return -1;
  }
}

/**
 * Per-workspace cache of the loaded graph, revalidated by the two files'
 * mtimes: a call against an unchanged graph costs two `stat`s, not two full
 * JSON parses. The host writes both files by atomic rename, so a new write
 * always changes the mtime.
 */
export function createSnapshotCache(
  resolvePaths: (workspacePath: string) => GraphFilePaths = defaultPaths,
): { get(workspacePath: string): LoadedGraph } {
  const entries = new Map<
    string,
    { graphMtime: number; searchMtime: number; loaded: LoadedGraph }
  >();
  return {
    get(workspacePath) {
      const p = resolvePaths(workspacePath);
      const graphMtime = mtimeOf(p.graph);
      const searchMtime = mtimeOf(p.search);
      const hit = entries.get(workspacePath);
      if (
        hit &&
        hit.graphMtime === graphMtime &&
        hit.searchMtime === searchMtime
      ) {
        return hit.loaded;
      }
      let bodies: SearchBodies | undefined;
      const loaded: LoadedGraph = {
        graph: readGraphSnapshot(p.graph),
        get bodies() {
          bodies ??= readSearchBodies(p.search);
          return bodies;
        },
      };
      entries.set(workspacePath, { graphMtime, searchMtime, loaded });
      return loaded;
    },
  };
}

/** Reads one file under `root` for snippets when no bodies are stored (spec 172 B2.5). */
export function diskBodyReader(
  root: string,
): (docPath: string) => string | undefined {
  return (docPath) => {
    try {
      return fs.readFileSync(path.join(root, docPath), "utf-8");
    } catch {
      return undefined;
    }
  };
}
