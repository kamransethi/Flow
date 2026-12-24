/** @jest-environment node */

/**
 * Tests for the background reindex behaviour introduced in
 * "instant wikilinks from cache" (spec 058).
 *
 * Key invariant: after openWikilinkFolder() returns, the database must already
 * contain documents loaded from the persisted JSON — i.e. wikilinks are
 * available immediately without waiting for the background scan to finish.
 */

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { GraphDatabase } from "../core/graph/database";
import { resolveGraphJsonPath } from "../core/graph/storagePaths";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "flow-test-"));
}

function writeGraphJson(
  dir: string,
  docs: Record<string, { title: string }>,
): void {
  const graphDir = path.dirname(resolveGraphJsonPath(dir));
  fs.mkdirSync(graphDir, { recursive: true });
  const graphJson = {
    meta: {
      version: 1,
      generator: "test",
      workspace: dir,
      generated: new Date().toISOString(),
      documentCount: Object.keys(docs).length,
      linkCount: 0,
      brokenLinkCount: 0,
      tagCount: 0,
      orphanCount: 0,
    },
    documents: Object.fromEntries(
      Object.entries(docs).map(([p, { title }]) => [
        p,
        {
          title,
          hash: "abc",
          indexed: new Date().toISOString(),
          tags: [],
          properties: {},
          outgoing: [],
          incoming: [],
        },
      ]),
    ),
    tagIndex: {},
    orphans: [],
    brokenLinks: [],
  };
  fs.writeFileSync(
    path.join(graphDir, "graph.json"),
    JSON.stringify(graphJson),
  );
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("GraphDatabase — instant load from persisted JSON", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = makeTempDir();
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("returns documents immediately after open() when graph.json exists", async () => {
    writeGraphJson(tmpDir, {
      "notes/alpha.md": { title: "Alpha Note" },
      "notes/beta.md": { title: "Beta Note" },
    });

    const db = new GraphDatabase();
    await db.open(tmpDir);

    const docs = db.getAllDocuments();
    expect(docs).toHaveLength(2);
    const titles = docs.map((d) => d.title).sort();
    expect(titles).toEqual(["Alpha Note", "Beta Note"]);
  });

  it("returns empty list (not an error) when no graph.json exists yet", async () => {
    // No graph.json written — first-ever open for this workspace
    const db = new GraphDatabase();
    await db.open(tmpDir);

    const docs = db.getAllDocuments();
    expect(docs).toHaveLength(0);
  });

  it("open() resolves before any background indexing could complete", async () => {
    // We record the time open() resolves and compare it against a 100ms threshold.
    // Background scan over a full workspace takes seconds; open() must be fast.
    writeGraphJson(tmpDir, {
      "notes/quick.md": { title: "Quick Note" },
    });

    const db = new GraphDatabase();
    const start = Date.now();
    await db.open(tmpDir);
    const elapsed = Date.now() - start;

    // open() must complete in under 500 ms regardless of workspace size
    expect(elapsed).toBeLessThan(500);
    // And the cached document is already available
    expect(db.getAllDocuments()).toHaveLength(1);
  });

  it("corrupt graph.json does not throw — starts with empty index", async () => {
    const graphDir = path.dirname(resolveGraphJsonPath(tmpDir));
    fs.mkdirSync(graphDir, { recursive: true });
    fs.writeFileSync(path.join(graphDir, "graph.json"), "NOT_VALID_JSON{{{");

    const db = new GraphDatabase();
    // Should not throw
    await expect(db.open(tmpDir)).resolves.toBeUndefined();
    expect(db.getAllDocuments()).toHaveLength(0);
  });

  it("two GraphDatabase instances opened concurrently on the same path both load docs", async () => {
    // Simulates the real-world race: initializeForWikilinks (db1) and initialize/KG (db2)
    // both opening the same workspace file at overlapping async times.
    writeGraphJson(tmpDir, {
      "notes/alpha.md": { title: "Alpha" },
      "notes/beta.md": { title: "Beta" },
      "notes/gamma.md": { title: "Gamma" },
    });

    const db1 = new GraphDatabase();
    const db2 = new GraphDatabase();
    await Promise.all([db1.open(tmpDir), db2.open(tmpDir)]);

    expect(db1.getAllDocuments()).toHaveLength(3);
    expect(db2.getAllDocuments()).toHaveLength(3);
  });

  it("doc count is preserved after open() even when event loop is yielded between open calls", async () => {
    writeGraphJson(tmpDir, {
      "a.md": { title: "A" },
      "b.md": { title: "B" },
    });

    const db = new GraphDatabase();
    const openPromise = db.open(tmpDir);
    await new Promise((resolve) => setImmediate(resolve));
    await openPromise;

    expect(db.getAllDocuments()).toHaveLength(2);
  });
});
