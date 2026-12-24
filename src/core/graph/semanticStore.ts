/**
 * On-disk semantic index (spec 165): `<workspace storage>/semantic/` holds
 * `manifest.json`, `chunks.jsonl` (row i ↔ vector i) and `vectors.bin`
 * (float32 little-endian, chunks × dimensions). The writer renames the data
 * files first and the manifest last, so a reader that sees a new generation
 * sees matching data. Text is not stored. Shared by host and MCP server.
 */

import * as fs from "fs";
import * as path from "path";
import { SEMANTIC_MODEL } from "../../shared/semanticModel";
import { CHUNKER_VERSION } from "./semanticChunker";
import { getFlowHomeDir, getWorkspaceStorageDir } from "./storagePaths";

export interface SemanticChunkRow {
  path: string;
  headerPath: string;
  start: number;
  end: number;
  /** sha256 hex of the file's UTF-8 content, same as `GraphDocument.hash`. */
  hash: string;
  kind: "markdown";
}

export interface SemanticManifest {
  schema: 1;
  model: string;
  revision: string;
  dimensions: number;
  chunkerVersion: number;
  generation: number;
  files: number;
  chunks: number;
  indexedAt: string;
}

export interface SemanticIndex {
  manifest: SemanticManifest;
  rows: SemanticChunkRow[];
  /** rows.length × dimensions, row-major. */
  vectors: Float32Array;
}

const MANIFEST = "manifest.json";
const CHUNKS = "chunks.jsonl";
const VECTORS = "vectors.bin";

export function semanticDir(workspacePath: string): string {
  return path.join(getWorkspaceStorageDir(workspacePath), "semantic");
}

export function semanticModelDir(): string {
  return path.join(
    getFlowHomeDir(),
    "models",
    SEMANTIC_MODEL.id,
    SEMANTIC_MODEL.revision,
  );
}

/** The manifest, or null when absent, unreadable or built by another model/chunker. */
export function readSemanticManifest(dir: string): SemanticManifest | null {
  try {
    const m = JSON.parse(
      fs.readFileSync(path.join(dir, MANIFEST), "utf8"),
    ) as Partial<SemanticManifest>;
    if (
      m.schema !== 1 ||
      m.model !== SEMANTIC_MODEL.id ||
      m.revision !== SEMANTIC_MODEL.revision ||
      m.dimensions !== SEMANTIC_MODEL.dimensions ||
      m.chunkerVersion !== CHUNKER_VERSION
    ) {
      return null;
    }
    return m as SemanticManifest;
  } catch {
    return null;
  }
}

export function readSemanticIndex(dir: string): SemanticIndex | null {
  const manifest = readSemanticManifest(dir);
  if (!manifest) return null;
  try {
    const rows = fs
      .readFileSync(path.join(dir, CHUNKS), "utf8")
      .split("\n")
      .filter((line) => line.trim() !== "")
      .map((line) => JSON.parse(line) as SemanticChunkRow);
    const buf = fs.readFileSync(path.join(dir, VECTORS));
    const count = buf.byteLength / 4;
    if (
      rows.length !== manifest.chunks ||
      count !== rows.length * manifest.dimensions
    ) {
      return null;
    }
    const vectors = new Float32Array(count);
    for (let i = 0; i < count; i++) vectors[i] = buf.readFloatLE(i * 4);
    return { manifest, rows, vectors };
  } catch {
    return null;
  }
}

function writeAtomic(file: string, data: string | Buffer): void {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

export function writeSemanticIndex(
  dir: string,
  index: { rows: SemanticChunkRow[]; vectors: Float32Array },
  previousGeneration: number,
): SemanticManifest {
  const dims = SEMANTIC_MODEL.dimensions;
  if (index.vectors.length !== index.rows.length * dims) {
    throw new Error(
      `Semantic index has ${index.rows.length} rows but ${index.vectors.length / dims} vectors`,
    );
  }
  fs.mkdirSync(dir, { recursive: true });
  const buf = Buffer.alloc(index.vectors.length * 4);
  index.vectors.forEach((v, i) => buf.writeFloatLE(v, i * 4));
  const jsonl = index.rows.map((r) => JSON.stringify(r)).join("\n");
  writeAtomic(path.join(dir, CHUNKS), jsonl ? `${jsonl}\n` : "");
  writeAtomic(path.join(dir, VECTORS), buf);
  const manifest: SemanticManifest = {
    schema: 1,
    model: SEMANTIC_MODEL.id,
    revision: SEMANTIC_MODEL.revision,
    dimensions: dims,
    chunkerVersion: CHUNKER_VERSION,
    generation: previousGeneration + 1,
    files: new Set(index.rows.map((r) => r.path)).size,
    chunks: index.rows.length,
    indexedAt: new Date().toISOString(),
  };
  writeAtomic(path.join(dir, MANIFEST), JSON.stringify(manifest, null, 2));
  return manifest;
}

export function deleteSemanticIndex(dir: string): void {
  fs.rmSync(dir, { recursive: true, force: true });
}

/** Total bytes of the files in `dir`; 0 when it is missing. */
export function semanticIndexSizeBytes(dir: string): number {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isFile())
      .reduce((sum, e) => sum + fs.statSync(path.join(dir, e.name)).size, 0);
  } catch {
    return 0;
  }
}
