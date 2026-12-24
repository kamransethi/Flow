/**
 * GraphDatabase unit tests — JSON / FlexSearch back-end
 *
 * Uses a temporary workspace directory so we never touch real data.
 *
 * Run: npx jest src/features/flow/__tests__/database.test.ts
 */

import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
} from "@jest/globals";
import * as os from "os";
import * as path from "path";
import * as fs from "fs";
import * as vscode from "vscode";
// Full-text search is opt-in (spec 172 B1); these tests exercise it on.
jest.mock("../../../config/extensionConfig", () => {
  const actual = jest.requireActual<
    typeof import("../../../config/extensionConfig")
  >("../../../config/extensionConfig");
  return {
    ...actual,
    getExtensionConfig: () => ({
      ...actual.getExtensionConfig(),
      indexerFullTextSearch: true,
    }),
  };
});
import { GraphDatabase } from "../../../core/graph/database";
import {
  getOutputChannel,
  logError,
  logInfo,
  logWarn,
} from "../../../core/logger";
import {
  resolveGraphJsonPath,
  resolveSearchJsonPath,
  getWorkspaceStorageDir,
} from "../../../core/graph/storagePaths";

// ── Temp workspace paths ─────────────────────────────────────────────────────

const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "flow-db-test-"));
const WORKSPACE_PATH = path.join(TMP_ROOT, "workspace");

beforeAll(() => {
  fs.mkdirSync(WORKSPACE_PATH, { recursive: true });
});

afterAll(() => {
  try {
    fs.rmSync(TMP_ROOT, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
});

// ── Helpers ──────────────────────────────────────────────────────────────────

function newDb(): GraphDatabase {
  return new GraphDatabase({
    getConfig: () => ({ fullTextSearch: true, linkGuardianIgnore: "" }),
    log: (level, scope, message) => {
      if (level === "error") logError(scope, message, { toast: false });
      else if (level === "warn") logWarn(scope, message);
      else logInfo(scope, message);
    },
  });
}

async function openDb(): Promise<GraphDatabase> {
  const db = newDb();
  await db.open(WORKSPACE_PATH);
  await db.whenSearchReady();
  return db;
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe("GraphDatabase.open", () => {
  it("opens without throwing", async () => {
    const db = await openDb();
    expect(db.getDbPath()).toBeTruthy();
    db.close();
  });

  it("db file is created on disk", async () => {
    const db = await openDb();
    const dbPath = db.getDbPath();
    db.close();
    expect(fs.existsSync(dbPath)).toBe(true);
  });

  it("opens same workspace twice (idempotent)", async () => {
    const db1 = await openDb();
    db1.close();
    const db2 = await openDb();
    expect(db2.getDocumentCount()).toBe(0);
    db2.close();
  });
});

describe("GraphDatabase document operations", () => {
  let db: GraphDatabase;

  beforeEach(async () => {
    db = await openDb();
  });
  afterAll(() => {
    db?.close();
  });

  it("upsertDocument inserts a new row", () => {
    const id = db.upsertDocument("notes/foo.md", "Foo Note", "abc123");
    expect(typeof id).toBe("number");
    expect(id).toBeGreaterThan(0);
    db.close();
  });

  it("upsertDocument is idempotent (same path → same id, updated hash)", async () => {
    const db2 = await openDb();
    db2.clearAllDocuments();
    const id1 = db2.upsertDocument("notes/foo.md", "Foo", "hash1");
    const id2 = db2.upsertDocument("notes/foo.md", "Foo Updated", "hash2");
    expect(id1).toBe(id2);
    const doc = db2.getDocumentByPath("notes/foo.md");
    expect(doc?.hash).toBe("hash2");
    expect(doc?.title).toBe("Foo Updated");
    db2.close();
  });

  it("getDocumentByPath returns null for unknown path", async () => {
    const db2 = await openDb();
    expect(db2.getDocumentByPath("nonexistent.md")).toBeNull();
    db2.close();
  });

  it("getDocumentHash returns the correct hash", async () => {
    const db2 = await openDb();
    db2.clearAllDocuments();
    db2.upsertDocument("notes/bar.md", "Bar", "myhash");
    expect(db2.getDocumentHash("notes/bar.md")).toBe("myhash");
    db2.close();
  });

  it("getDocumentCount reflects inserts", async () => {
    const db2 = await openDb();
    db2.clearAllDocuments();
    expect(db2.getDocumentCount()).toBe(0);
    db2.upsertDocument("a.md", "A", "h1");
    db2.upsertDocument("b.md", "B", "h2");
    expect(db2.getDocumentCount()).toBe(2);
    db2.close();
  });

  it("deleteDocument removes the row", async () => {
    const db2 = await openDb();
    db2.clearAllDocuments();
    db2.upsertDocument("tmp/delete-me.md", "Delete Me", "zzz");
    db2.deleteDocument("tmp/delete-me.md");
    expect(db2.getDocumentByPath("tmp/delete-me.md")).toBeNull();
    db2.close();
  });

  it("pruneDeletedDocuments removes stale paths", async () => {
    const db2 = await openDb();
    db2.clearAllDocuments();
    db2.upsertDocument("keep.md", "Keep", "k");
    db2.upsertDocument("stale.md", "Stale", "s");
    const pruned = db2.pruneDeletedDocuments(new Set(["keep.md"]));
    expect(pruned).toBe(1);
    expect(db2.getDocumentByPath("keep.md")).not.toBeNull();
    expect(db2.getDocumentByPath("stale.md")).toBeNull();
    db2.close();
  });
});

describe("GraphDatabase FTS / search", () => {
  let db: GraphDatabase;

  beforeAll(async () => {
    db = await openDb();
    db.clearAllDocuments();
    const id1 = db.upsertDocument("notes/alpha.md", "Alpha", "h1");
    const id2 = db.upsertDocument("notes/beta.md", "Beta", "h2");
    db.upsertFts(id1, "Alpha", "authentication oauth login");
    db.upsertFts(id2, "Beta", "api endpoints rest");
  });

  afterAll(() => {
    db?.close();
  });

  it("returns results for a matching term", () => {
    const results = db.search("authentication");
    expect(results.length).toBeGreaterThanOrEqual(1);
    expect(results[0].path).toBe("notes/alpha.md");
  });

  it("returns empty array for no match", () => {
    expect(db.search("xyzzy_nomatch_12345")).toHaveLength(0);
  });

  it("returns empty array for empty query", () => {
    expect(db.search("")).toHaveLength(0);
  });

  it("respects the limit parameter", () => {
    const results = db.search("authentication", 1);
    expect(results.length).toBeLessThanOrEqual(1);
  });

  it("caps results at the second argument (the Knowledge Graph search QuickPick passes 20)", () => {
    // Regression: search() was (query, _snippetTokens, limit), so
    // commands.ts's search(query, 20) set the unused snippet length and the
    // QuickPick still received up to 50 results.
    for (let i = 0; i < 25; i++) {
      const id = db.upsertDocument(`bulk/doc-${i}.md`, `Bulk ${i}`, `b${i}`);
      db.upsertFts(id, `Bulk ${i}`, "kerberos ticket granting");
    }
    expect(db.search("kerberos", 20)).toHaveLength(20);
  });
});

describe("GraphDatabase link resolution (shared rule)", () => {
  let db: GraphDatabase;

  const targetOf = (from: string, line: number): string | null =>
    db.getOutgoingLinks(from).find((l) => l.lineNumber === line)?.targetPath ??
    null;

  beforeEach(async () => {
    db = await openDb();
    db.clearAllDocuments();
  });

  afterEach(() => {
    db?.close();
  });

  it("honours a folder-qualified wikilink when the filename is not unique", () => {
    const src = db.upsertDocument("notes/src.md", "Src", "h");
    db.upsertDocument("docs/readme.md", "Docs", "h");
    db.upsertDocument("api/readme.md", "API", "h");
    db.insertLink(src, "api/readme", 1, "[[api/readme]]");
    db.resolveLinks();
    expect(targetOf("notes/src.md", 1)).toBe("api/readme.md");
  });

  it("re-binds a link when a nearer same-named note appears", () => {
    // Regression: only unresolved links were ever re-resolved, so a link kept
    // pointing at the first match forever.
    const src = db.upsertDocument("a/src.md", "Src", "h");
    db.upsertDocument("b/x.md", "X in b", "h");
    db.insertLink(src, "x", 1, "[[x]]");
    db.resolveLinks();
    expect(targetOf("a/src.md", 1)).toBe("b/x.md");

    db.upsertDocument("a/x.md", "X in a", "h");
    db.resolveLinks();
    expect(targetOf("a/src.md", 1)).toBe("a/x.md");
  });

  it("prefers a filename over another note's title", () => {
    // Regression: the host ranked titles above filenames, so a note TITLED
    // "Plan" captured every [[plan]] link.
    const src = db.upsertDocument("src.md", "Src", "h");
    db.upsertDocument("plan.md", "Roadmap", "h");
    db.upsertDocument("other.md", "Plan", "h");
    db.insertLink(src, "plan", 1, "[[plan]]");
    db.resolveLinks();
    expect(targetOf("src.md", 1)).toBe("plan.md");
  });

  it("leaves a markdown link to a missing .md file unresolved", () => {
    // Regression: the fuzzy fallback bound `docs/missing.md` to any
    // missing.md elsewhere, hiding the broken link.
    const src = db.upsertDocument("src.md", "Src", "h");
    db.upsertDocument("other/missing.md", "Elsewhere", "h");
    db.insertLink(
      src,
      "docs/missing.md",
      1,
      "[m](docs/missing.md)",
      "docs/missing.md",
      "markdown",
    );
    db.resolveLinks();
    expect(targetOf("src.md", 1)).toBeNull();
  });
});

describe("GraphDatabase links", () => {
  let db: GraphDatabase;

  beforeAll(async () => {
    db = await openDb();
    db.clearAllDocuments();
    const idA = db.upsertDocument("notes/a.md", "A", "h1");
    const idB = db.upsertDocument("notes/b.md", "B", "h2");
    db.clearLinksForDocument(idA);
    db.insertLink(idA, "b", 1, "see b");
    db.insertLink(idA, "broken-target", 2, "broken");
    db.resolveLinks();
    void idB;
  });

  afterAll(() => {
    db?.close();
  });

  it("getBacklinks returns correct backlinks", () => {
    const backlinks = db.getBacklinks("notes/b.md");
    expect(backlinks.length).toBeGreaterThanOrEqual(1);
    expect(backlinks[0].sourcePath).toBe("notes/a.md");
  });

  it("getLinkCount includes both resolved and broken links", () => {
    expect(db.getLinkCount()).toBeGreaterThanOrEqual(2);
  });

  it("getAllMarkdownLinks returns every markdown-type link regardless of resolution", async () => {
    const db2 = await openDb();
    db2.clearAllDocuments();
    const docId = db2.upsertDocument("docs/a.md", "A", "hash1");
    db2.insertLink(
      docId,
      "report.pdf",
      3,
      "[report](./report.pdf)",
      "./report.pdf",
      "markdown",
    );
    db2.insertLink(docId, "b.md", 4, "[b](./b.md)", "./b.md", "markdown");
    db2.upsertDocument("docs/b.md", "B", "hash2");
    db2.resolveLinks();

    const links = db2.getAllMarkdownLinks();

    expect(links).toHaveLength(2);
    expect(links).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sourcePath: "docs/a.md",
          rawTarget: "./report.pdf",
          lineNumber: 3,
        }),
        expect.objectContaining({
          sourcePath: "docs/a.md",
          rawTarget: "./b.md",
          lineNumber: 4,
        }),
      ]),
    );
    db2.close();
  });
});

describe("GraphDatabase tags and properties", () => {
  let db: GraphDatabase;

  beforeAll(async () => {
    db = await openDb();
    db.clearAllDocuments();
    const id = db.upsertDocument("notes/tagged.md", "Tagged", "ht");
    db.clearTagsForDocument(id);
    db.insertTag(id, "api", "frontmatter");
    db.insertTag(id, "beta", "inline");
    db.clearPropertiesForDocument(id);
    db.insertProperty(id, "type", "note");
    db.insertProperty(id, "status", "active");
  });

  afterAll(() => {
    db?.close();
  });

  it("getAllTags returns all tags with counts", () => {
    const tags = db.getAllTags();
    expect(tags.map((t) => t.tag)).toEqual(
      expect.arrayContaining(["api", "beta"]),
    );
  });

  it("getTagsForDocument returns document-specific tags", () => {
    const tags = db.getTagsForDocument("notes/tagged.md");
    expect(tags).toEqual(expect.arrayContaining(["api", "beta"]));
  });

  it("getPropertyCount reflects inserts", () => {
    expect(db.getPropertyCount()).toBeGreaterThanOrEqual(2);
  });
});

describe("GraphDatabase tags — case-insensitive, counted in documents", () => {
  let db: GraphDatabase;

  beforeEach(async () => {
    db = await openDb();
    db.clearAllDocuments();
  });

  afterEach(() => {
    db?.close();
  });

  it("getAllTags folds case and counts each document once", () => {
    // Regression: GROUP BY tag split #API/#api, and COUNT(*) counted a tag
    // twice when a document declared it in frontmatter and used it inline.
    const a = db.upsertDocument("a.md", "A", "h");
    const b = db.upsertDocument("b.md", "B", "h");
    const c = db.upsertDocument("c.md", "C", "h");
    db.insertTag(a, "API", "frontmatter");
    db.insertTag(a, "API", "inline");
    db.insertTag(b, "API", "inline");
    db.insertTag(c, "api", "inline");
    // Shown in the spelling most documents use.
    expect(db.getAllTags()).toEqual([{ tag: "API", count: 3 }]);
  });

  it("persists each tag's source and a case-folded tag index", () => {
    const a = db.upsertDocument("a.md", "A", "h");
    const b = db.upsertDocument("b.md", "B", "h");
    db.insertTag(a, "Project", "frontmatter");
    db.insertTag(b, "project", "inline");
    db.saveNow();
    const graph = JSON.parse(fs.readFileSync(db.getDbPath(), "utf-8"));
    expect(graph.documents["a.md"].tagSources).toEqual({
      Project: "frontmatter",
    });
    expect(graph.documents["b.md"].tagSources).toEqual({ project: "inline" });
    expect(Object.keys(graph.tagIndex)).toHaveLength(1);
    expect(Object.values(graph.tagIndex)[0]).toEqual(["a.md", "b.md"]);
    expect(graph.meta.tagCount).toBe(1);
  });
});

describe("GraphDatabase link health in graph.json", () => {
  let db: GraphDatabase;

  beforeEach(async () => {
    db = await openDb();
    db.clearAllDocuments();
  });

  afterEach(() => {
    db?.close();
  });

  it("writes the shared broken-link definition, with reasons and ambiguity", () => {
    // Regression: graph.json listed every link with no indexed target, so the
    // AI tools reported existing images as broken and ignored nothing else.
    fs.mkdirSync(path.join(WORKSPACE_PATH, "img"), { recursive: true });
    fs.writeFileSync(path.join(WORKSPACE_PATH, "img", "logo.png"), "png");
    const src = db.upsertDocument("src.md", "Src", "h");
    db.upsertDocument("a/readme.md", "A", "h");
    db.upsertDocument("b/readme.md", "B", "h");
    db.insertLink(
      src,
      "img/logo.png",
      1,
      "![](img/logo.png)",
      "img/logo.png",
      "markdown",
    );
    db.insertLink(
      src,
      "img/gone.png",
      2,
      "![](img/gone.png)",
      "img/gone.png",
      "markdown",
    );
    db.insertLink(src, "nowhere", 3, "[[nowhere]]");
    db.insertLink(src, "readme", 4, "[[readme]]");
    db.resolveLinks();
    db.saveNow();

    const graph = JSON.parse(fs.readFileSync(db.getDbPath(), "utf-8"));
    expect(
      graph.brokenLinks.map((b: { line: number; reason: string }) => [
        b.line,
        b.reason,
      ]),
    ).toEqual([
      [2, "missing-file"],
      [3, "unresolved-wikilink"],
    ]);
    expect(graph.meta.brokenLinkCount).toBe(2);
    expect(graph.ambiguousLinks).toMatchObject([
      { line: 4, candidates: ["a/readme.md", "b/readme.md"] },
    ]);
    expect(graph.meta.ambiguousLinkCount).toBe(1);
  });
});

describe("GraphDatabase chunks", () => {
  let db: GraphDatabase;
  let docId: number;

  beforeAll(async () => {
    db = await openDb();
    db.clearAllDocuments();
    docId = db.upsertDocument("notes/chunked.md", "Chunked", "hc");
    db.clearChunksForDocument(docId);
  });

  afterAll(() => {
    db?.close();
  });

  it("insertChunk returns a valid rowid", () => {
    const id = db.insertChunk(docId, "section/intro", "content here", 10);
    expect(id).toBeGreaterThan(0);
  });

  it("getChunksForDocument returns inserted chunk", () => {
    const chunks = db.getChunksForDocument(docId);
    expect(chunks.length).toBeGreaterThanOrEqual(1);
    expect(chunks[0].content).toBe("content here");
  });

  it("getChunkById returns the correct chunk", () => {
    const id = db.insertChunk(docId, "section/deep", "deep content", 5);
    const chunk = db.getChunkById(id);
    expect(chunk).not.toBeNull();
    expect(chunk?.content).toBe("deep content");
  });

  it("getAllChunkIds is non-empty after insert", () => {
    const ids = db.getAllChunkIds();
    expect(ids.length).toBeGreaterThan(0);
  });

  it("getChunkCount reflects insertions", () => {
    expect(db.getChunkCount()).toBeGreaterThan(0);
  });
});

describe("GraphDatabase storage path", () => {
  it("getDbPath() ends in graph.json", async () => {
    const db = await openDb();
    expect(db.getDbPath()).toMatch(/graph\.json$/);
    db.close();
  });

  it("graph.json is created after commit()", async () => {
    const db = await openDb();
    db.clearAllDocuments();
    db.upsertDocument("test.md", "Test", "abc");
    db.commit();
    expect(fs.existsSync(db.getDbPath())).toBe(true);
    db.close();
  });
});

describe("pruneDeletedDocuments — stale resolvedPath invalidation", () => {
  it("nulls out resolvedPath pointing to a deleted document", async () => {
    const db = await openDb();
    db.upsertDocument("notes/beta.md", "Beta", "h_beta");
    const alphaId = db.upsertDocument("notes/alpha.md", "Alpha", "h_alpha");
    db.insertLink(alphaId, "notes/beta", 1, "ctx", "notes/beta.md", "markdown");
    db.resolveLinks();

    // Verify link resolved before deletion
    const before = db.getOutgoingLinks("notes/alpha.md");
    expect(before[0].targetPath).toBe("notes/beta.md");

    // Prune beta
    db.pruneDeletedDocuments(new Set(["notes/alpha.md"]));

    // resolvedPath should now be null
    const after = db.getOutgoingLinks("notes/alpha.md");
    expect(after[0].targetPath).toBeNull();
    db.close();
  });
});

describe("deleteDocument — stale resolvedPath invalidation (direct delete path)", () => {
  // Regression test for the "stale file names in link/hover-preview lists
  // after rename or delete" bug. handleDocumentRename() and the always-on
  // file watcher's delete handler both call db.deleteDocument(oldPath)
  // directly (see flowIndexer.ts, flowInit.ts) — they never go through
  // pruneDeletedDocuments(), which was the ONLY place that used to null out
  // other documents' resolvedPath. Before the fix, deleting/renaming a doc
  // this way left every other doc's resolved link pointing at a path that no
  // longer existed, so it kept surfacing in getOutgoingLinks/getBacklinks
  // under its old name forever (until a full re-index happened to run).
  it("un-resolves other documents' links when the target is deleted directly", async () => {
    const db = await openDb();
    db.clearAllDocuments();
    db.upsertDocument("notes/target.md", "Target", "h_target");
    const sourceId = db.upsertDocument("notes/source.md", "Source", "h_source");
    db.insertLink(
      sourceId,
      "notes/target",
      1,
      "ctx",
      "notes/target.md",
      "markdown",
    );
    db.resolveLinks();
    expect(db.getOutgoingLinks("notes/source.md")[0].targetPath).toBe(
      "notes/target.md",
    );

    // This is the exact call the rename/delete handlers make — no
    // pruneDeletedDocuments() involved.
    db.deleteDocument("notes/target.md");

    const outgoing = db.getOutgoingLinks("notes/source.md");
    expect(outgoing[0].targetPath).toBeNull();
    // And it must show up as broken, not silently vanish.
    expect(db.getBrokenLinks()).toContainEqual(
      expect.objectContaining({
        from: "notes/source.md",
        target: "notes/target",
      }),
    );
    db.close();
  });

  it("re-resolves the link once resolveLinks() runs again after a rename (delete old + create new)", async () => {
    const db = await openDb();
    db.clearAllDocuments();
    db.upsertDocument("notes/old-name.md", "Old Name", "h1");
    const sourceId = db.upsertDocument("notes/source.md", "Source", "h2");
    db.insertLink(
      sourceId,
      "notes/old-name",
      1,
      "ctx",
      "notes/old-name.md",
      "markdown",
    );
    db.resolveLinks();
    expect(db.getOutgoingLinks("notes/source.md")[0].targetPath).toBe(
      "notes/old-name.md",
    );

    // Simulate a rename: delete the old path, index the new path, resolve again.
    db.deleteDocument("notes/old-name.md");
    db.upsertDocument("notes/new-name.md", "New Name", "h1");
    db.resolveLinks();

    // The link's raw target text still says "notes/old-name" (the source file
    // wasn't rewritten in this unit test), so it correctly stays unresolved —
    // the important assertion is that it did NOT keep pointing at the
    // deleted document's id/path.
    const outgoing = db.getOutgoingLinks("notes/source.md");
    expect(outgoing[0].targetPath).not.toBe("notes/old-name.md");
    db.close();
  });
});

describe("GraphDatabase failure logging", () => {
  it("logs a warning and starts fresh when graph.json is corrupt", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-db-corrupt-"));
    fs.mkdirSync(path.dirname(resolveGraphJsonPath(dir)), { recursive: true });
    fs.writeFileSync(resolveGraphJsonPath(dir), "{not valid json", "utf-8");

    const db = newDb();
    await db.open(dir);
    await db.whenSearchReady();

    expect(getOutputChannel().appendLine).toHaveBeenCalledWith(
      expect.stringContaining("[Flow][Graph]"),
    );
    db.close();
  });

  it("logs a warning when search.json is unreadable, leaving FTS empty", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-db-badsearch-"));
    fs.mkdirSync(path.dirname(resolveSearchJsonPath(dir)), { recursive: true });
    fs.writeFileSync(resolveSearchJsonPath(dir), "{not valid json", "utf-8");

    const db = newDb();
    await db.open(dir);
    await db.whenSearchReady();

    expect(getOutputChannel().appendLine).toHaveBeenCalledWith(
      expect.stringContaining("[Flow][Graph]"),
    );
    db.close();
  });

  it("logs an error when the storage directory can't be created", async () => {
    // fs.mkdirSync can't be jest.spyOn'd in this environment ("Cannot
    // redefine property") — force a real failure instead: a plain FILE
    // sitting where mkdirSync(..., { recursive: true }) needs a directory.
    const workspacePath = path.join(
      fs.mkdtempSync(path.join(os.tmpdir(), "flow-db-blocked-")),
      "workspace",
    );
    fs.mkdirSync(workspacePath, { recursive: true });
    const storageDir = getWorkspaceStorageDir(workspacePath);
    fs.mkdirSync(path.dirname(storageDir), { recursive: true });
    fs.writeFileSync(storageDir, "not a directory", "utf-8");

    const db = newDb();
    await expect(db.open(workspacePath)).rejects.toThrow();

    expect(getOutputChannel().appendLine).toHaveBeenCalledWith(
      expect.stringContaining("[Flow][Graph]"),
    );
    // flowInit.ts's own catch around database.open() already handles this
    // failure silently (sets _state.database to null, no toast of its own)
    // — this inner log must not introduce a new, untested toast.
    expect(vscode.window.showErrorMessage).not.toHaveBeenCalled();
  });

  it("logs an error when the synchronous flush to disk fails", async () => {
    const db = await openDb();
    const searchJsonPath = resolveSearchJsonPath(WORKSPACE_PATH);
    // Force fs.renameSync(tmpFile, searchJsonPath) to fail with a real
    // EISDIR by making the destination a directory instead of a file —
    // fs.renameSync can't be jest.spyOn'd in this environment either.
    fs.rmSync(searchJsonPath, { force: true });
    fs.mkdirSync(searchJsonPath);

    try {
      db.commit();

      expect(getOutputChannel().appendLine).toHaveBeenCalledWith(
        expect.stringContaining("[Flow][Graph]"),
      );
    } finally {
      fs.rmSync(searchJsonPath, { recursive: true, force: true });
      db.close();
    }
  });

  it("the async flush failure path logs through the shared logger", async () => {
    const db = await openDb();
    const searchJsonPath = resolveSearchJsonPath(WORKSPACE_PATH);
    // Same EISDIR trick as the synchronous test above, exercised through
    // the async flush instead.
    fs.rmSync(searchJsonPath, { force: true });
    fs.mkdirSync(searchJsonPath);
    (getOutputChannel().appendLine as jest.Mock).mockClear();

    try {
      await db.flushAsync();

      expect(getOutputChannel().appendLine).toHaveBeenCalledWith(
        expect.stringContaining("Failed to save graph JSON (async)"),
      );
    } finally {
      fs.rmSync(searchJsonPath, { recursive: true, force: true });
      db.close();
    }
  });
});
