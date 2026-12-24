import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { SEMANTIC_MODEL } from "../../../shared/semanticModel";
import {
  deleteSemanticIndex,
  readSemanticIndex,
  semanticDir,
  semanticIndexSizeBytes,
  semanticModelDir,
  writeSemanticIndex,
  type SemanticChunkRow,
} from "../../../core/graph/semanticStore";
import {
  getFlowHomeDir,
  getWorkspaceStorageDir,
} from "../../../core/graph/storagePaths";

const DIMS = SEMANTIC_MODEL.dimensions;

function rows(n: number): SemanticChunkRow[] {
  return Array.from({ length: n }, (_, i) => ({
    path: `docs/n${i % 2}.md`,
    headerPath: `H${i}`,
    start: i * 10,
    end: i * 10 + 5,
    hash: `hash${i % 2}`,
    kind: "markdown" as const,
  }));
}

function vectors(n: number): Float32Array {
  const v = new Float32Array(n * DIMS);
  for (let i = 0; i < v.length; i++) v[i] = Math.sin(i) / 7;
  return v;
}

describe("semanticStore", () => {
  let dir: string;

  beforeEach(() => {
    dir = path.join(
      fs.mkdtempSync(path.join(os.tmpdir(), "semantic-store-")),
      "semantic",
    );
  });

  afterEach(() => {
    fs.rmSync(path.dirname(dir), { recursive: true, force: true });
  });

  it("derives paths from storagePaths", () => {
    expect(semanticDir("/ws")).toBe(
      path.join(getWorkspaceStorageDir("/ws"), "semantic"),
    );
    expect(semanticModelDir()).toBe(
      path.join(
        getFlowHomeDir(),
        "models",
        SEMANTIC_MODEL.id,
        SEMANTIC_MODEL.revision,
      ),
    );
  });

  it("returns null when nothing is stored", () => {
    expect(readSemanticIndex(dir)).toBeNull();
    expect(semanticIndexSizeBytes(dir)).toBe(0);
  });

  it("round-trips rows and vectors and bumps the generation", () => {
    const v = vectors(3);
    const manifest = writeSemanticIndex(dir, { rows: rows(3), vectors: v }, 4);
    expect(manifest).toMatchObject({
      schema: 1,
      model: SEMANTIC_MODEL.id,
      revision: SEMANTIC_MODEL.revision,
      dimensions: DIMS,
      generation: 5,
      files: 2,
      chunks: 3,
    });
    const read = readSemanticIndex(dir);
    expect(read?.manifest).toEqual(manifest);
    expect(read?.rows).toEqual(rows(3));
    expect(Array.from(read?.vectors ?? [])).toEqual(Array.from(v));
    expect(fs.readdirSync(dir).sort()).toEqual([
      "chunks.jsonl",
      "manifest.json",
      "vectors.bin",
    ]);
    expect(semanticIndexSizeBytes(dir)).toBeGreaterThan(3 * DIMS * 4);
  });

  it("writes an empty index", () => {
    writeSemanticIndex(dir, { rows: [], vectors: new Float32Array(0) }, 0);
    expect(readSemanticIndex(dir)).toMatchObject({
      rows: [],
      manifest: { chunks: 0 },
    });
  });

  it("rejects a vector count that does not match the rows", () => {
    expect(() =>
      writeSemanticIndex(dir, { rows: rows(2), vectors: vectors(1) }, 0),
    ).toThrow();
  });

  it.each([
    ["model", { model: "other/model" }],
    ["revision", { revision: "abc" }],
    ["dimensions", { dimensions: 768 }],
    ["chunker version", { chunkerVersion: 999 }],
    ["chunk count", { chunks: 7 }],
  ])("ignores an index whose %s differs", (_label, patch) => {
    writeSemanticIndex(dir, { rows: rows(2), vectors: vectors(2) }, 0);
    const file = path.join(dir, "manifest.json");
    const m = JSON.parse(fs.readFileSync(file, "utf8")) as Record<
      string,
      unknown
    >;
    fs.writeFileSync(file, JSON.stringify({ ...m, ...patch }));
    expect(readSemanticIndex(dir)).toBeNull();
  });

  it("ignores truncated vectors and unreadable manifests", () => {
    writeSemanticIndex(dir, { rows: rows(2), vectors: vectors(2) }, 0);
    fs.writeFileSync(path.join(dir, "vectors.bin"), Buffer.alloc(8));
    expect(readSemanticIndex(dir)).toBeNull();
    fs.writeFileSync(path.join(dir, "manifest.json"), "{not json");
    expect(readSemanticIndex(dir)).toBeNull();
  });

  it("deletes the folder", () => {
    writeSemanticIndex(dir, { rows: rows(1), vectors: vectors(1) }, 0);
    deleteSemanticIndex(dir);
    expect(fs.existsSync(dir)).toBe(false);
    expect(() => deleteSemanticIndex(dir)).not.toThrow();
  });
});
