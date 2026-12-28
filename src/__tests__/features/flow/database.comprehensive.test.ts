/**
 * GraphDatabase — comprehensive coverage
 *
 * Fills the gaps left by database.test.ts: tag queries, heading extraction,
 * outgoing links, unlinked references, tag persistence round-trips,
 * schema-version migration, reload(), and getAllTags ordering.
 *
 * Every describe block uses its own isolated temp workspace directory so
 * graph.json files never collide between test suites.
 */

import { describe, it, expect, beforeAll, afterAll } from "@jest/globals";
import * as os from "os";
import * as path from "path";
import * as fs from "fs";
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
import { resolveGraphJsonPath } from "../../../core/graph/storagePaths";

/** Resolve the centralized storage directory that graph.json/search.json live in for a workspace. */
function flowDirFor(ws: string): string {
  return path.dirname(resolveGraphJsonPath(ws));
}

// ── Shared temp root ──────────────────────────────────────────────────────────

const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "flow-db-comp-"));

afterAll(() => {
  try {
    fs.rmSync(TMP_ROOT, { recursive: true, force: true });
  } catch {
    /* ignore cleanup errors */
  }
});

let wsCounter = 0;
function makeWs(): string {
  const ws = path.join(TMP_ROOT, `ws-${++wsCounter}`);
  fs.mkdirSync(ws, { recursive: true });
  return ws;
}

async function openDb(ws: string): Promise<GraphDatabase> {
  const db = new GraphDatabase({
    getConfig: () => ({ fullTextSearch: true, linkGuardianIgnore: "" }),
  });
  await db.open(ws);
  await db.whenSearchReady();
  return db;
}

// ── getDocsForTag ─────────────────────────────────────────────────────────────

describe("GraphDatabase.getDocsForTag", () => {
  let db: GraphDatabase;

  beforeAll(async () => {
    db = await openDb(makeWs());
    db.clearAllDocuments();

    const idA = db.upsertDocument("a.md", "Alpha", "h1");
    const idB = db.upsertDocument("b.md", "Beta", "h2");
    const idC = db.upsertDocument("c.md", "Gamma", "h3");
    const idD = db.upsertDocument("d.md", "Delta", "h4");

    // A and B share "project" (different case to verify case-insensitivity)
    db.insertTag(idA, "project", "frontmatter");
    db.insertTag(idB, "Project", "inline");
    // A also has a second tag
    db.insertTag(idA, "active", "inline");
    // C has an unrelated tag
    db.insertTag(idC, "archive", "frontmatter");
    // D has no tags (orphan from tag perspective)
    void idD;
  });

  afterAll(() => {
    db?.close();
  });

  it("returns all docs tagged with the queried tag", () => {
    const results = db.getDocsForTag("project");
    expect(results).toHaveLength(2);
    const paths = results.map((r) => r.path);
    expect(paths).toContain("a.md");
    expect(paths).toContain("b.md");
  });

  it("is case-insensitive — querying 'PROJECT' matches 'project' and 'Project'", () => {
    const results = db.getDocsForTag("PROJECT");
    expect(results).toHaveLength(2);
  });

  it("returns empty array when no doc has the requested tag", () => {
    expect(db.getDocsForTag("nonexistent-xyz-tag")).toHaveLength(0);
  });

  it("does not bleed across different tags", () => {
    const activeResults = db.getDocsForTag("active");
    expect(activeResults).toHaveLength(1);
    expect(activeResults[0].path).toBe("a.md");
  });

  it("includes the document title in each result", () => {
    const results = db.getDocsForTag("archive");
    expect(results[0].title).toBe("Gamma");
  });

  it("results are sorted alphabetically by title", () => {
    const results = db.getDocsForTag("project");
    const titles = results.map((r) => r.title);
    expect(titles).toEqual([...titles].sort((a, b) => a.localeCompare(b)));
  });

  it("returns empty array for a doc with no tags (tag query is precise)", () => {
    // d.md has no tags — querying any tag must not return it
    const results = db.getDocsForTag("active");
    const paths = results.map((r) => r.path);
    expect(paths).not.toContain("d.md");
  });

  it("single-doc result contains correct path and title", () => {
    const results = db.getDocsForTag("archive");
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ path: "c.md", title: "Gamma" });
  });
});

// ── getDocumentHeadings ───────────────────────────────────────────────────────

describe("GraphDatabase.getDocumentHeadings", () => {
  let db: GraphDatabase;

  beforeAll(async () => {
    db = await openDb(makeWs());
    db.clearAllDocuments();

    const idA = db.upsertDocument("rich.md", "Rich", "h1");
    db.upsertFts(
      idA,
      "Rich",
      "# Title\n## Section One\n### Subsection A\n## Section Two\n#### Deep Level\n###### Six",
    );

    const idB = db.upsertDocument("plain.md", "Plain", "h2");
    db.upsertFts(idB, "Plain", "Just body text, no headings here at all.");

    const idC = db.upsertDocument("mixed.md", "Mixed", "h3");
    db.upsertFts(
      idC,
      "Mixed",
      "Intro text.\n# Main Heading\nContent.\n## Sub\nMore.",
    );

    const idD = db.upsertDocument(
      "with-code-comment.md",
      "WithCodeComment",
      "h4",
    );
    db.upsertFts(
      idD,
      "WithCodeComment",
      "# Real Title\n\n## Quick Start\n\n```bash\n# Clone the repository\ngit clone https://example.com/repo.git\n```\n",
    );
  });

  afterAll(() => {
    db?.close();
  });

  it("extracts H1 with level 1", () => {
    const headings = db.getDocumentHeadings("rich.md");
    const h1 = headings.find((h) => h.label === "Title");
    expect(h1?.level).toBe(1);
  });

  it("extracts H2 with level 2", () => {
    const headings = db.getDocumentHeadings("rich.md");
    const h2 = headings.find((h) => h.label === "Section One");
    expect(h2?.level).toBe(2);
  });

  it("extracts H3 with level 3", () => {
    const headings = db.getDocumentHeadings("rich.md");
    const h3 = headings.find((h) => h.label === "Subsection A");
    expect(h3?.level).toBe(3);
  });

  it("extracts H4 and H6", () => {
    const headings = db.getDocumentHeadings("rich.md");
    const h4 = headings.find((h) => h.label === "Deep Level");
    const h6 = headings.find((h) => h.label === "Six");
    expect(h4?.level).toBe(4);
    expect(h6?.level).toBe(6);
  });

  it("returns headings in document order", () => {
    const headings = db.getDocumentHeadings("rich.md");
    expect(headings.map((h) => h.label)).toEqual([
      "Title",
      "Section One",
      "Subsection A",
      "Section Two",
      "Deep Level",
      "Six",
    ]);
  });

  it("returns empty array when document body has no headings", () => {
    expect(db.getDocumentHeadings("plain.md")).toHaveLength(0);
  });

  it("returns empty array for an unknown document path", () => {
    expect(db.getDocumentHeadings("does-not-exist.md")).toHaveLength(0);
  });

  it("skips non-heading lines in mixed content", () => {
    const headings = db.getDocumentHeadings("mixed.md");
    expect(headings).toHaveLength(2);
    expect(headings[0].label).toBe("Main Heading");
    expect(headings[1].label).toBe("Sub");
  });

  it("ignores a '# comment' line inside a fenced code block", () => {
    const headings = db.getDocumentHeadings("with-code-comment.md");
    expect(headings.map((h) => h.label)).toEqual(["Real Title", "Quick Start"]);
  });
});

// ── clearTagsForDocument + re-insert ──────────────────────────────────────────

describe("GraphDatabase — tag clearing and re-insertion", () => {
  let db: GraphDatabase;

  beforeAll(async () => {
    db = await openDb(makeWs());
    db.clearAllDocuments();
  });

  afterAll(() => {
    db?.close();
  });

  it("clearTagsForDocument removes all tags from the document", () => {
    const id = db.upsertDocument("clear-me.md", "Clear", "h");
    db.insertTag(id, "old1", "inline");
    db.insertTag(id, "old2", "frontmatter");
    db.clearTagsForDocument(id);
    expect(db.getTagsForDocument("clear-me.md")).toHaveLength(0);
  });

  it("re-inserting after clear replaces tags, does not accumulate old ones", () => {
    const id = db.upsertDocument("retag.md", "Retag", "h");
    db.insertTag(id, "stale", "inline");
    db.clearTagsForDocument(id);
    db.insertTag(id, "fresh", "frontmatter");

    const tags = db.getTagsForDocument("retag.md");
    expect(tags).toContain("fresh");
    expect(tags).not.toContain("stale");
  });

  it("getAllTags does not include cleared tags", () => {
    const id = db.upsertDocument("vanish.md", "Vanish", "h");
    db.insertTag(id, "ghost-tag", "inline");
    db.clearTagsForDocument(id);

    const all = db.getAllTags().map((t) => t.tag);
    expect(all).not.toContain("ghost-tag");
  });

  it("getDocsForTag does not return doc after its tag is cleared", () => {
    const id = db.upsertDocument("clear-doc.md", "Clear Doc", "h");
    db.insertTag(id, "temp-tag", "inline");
    expect(db.getDocsForTag("temp-tag")).toHaveLength(1);

    db.clearTagsForDocument(id);
    expect(db.getDocsForTag("temp-tag")).toHaveLength(0);
  });
});

// ── getOutgoingLinks ──────────────────────────────────────────────────────────

describe("GraphDatabase.getOutgoingLinks", () => {
  let db: GraphDatabase;

  beforeAll(async () => {
    db = await openDb(makeWs());
    db.clearAllDocuments();

    const idSrc = db.upsertDocument("source.md", "Source", "hs");
    const idTarget = db.upsertDocument("target.md", "Target", "ht");
    db.clearLinksForDocument(idSrc);
    db.insertLink(idSrc, "target", 5, "see [[target]]");
    db.insertLink(idSrc, "ghost-page", 10, "also [[ghost-page]]");
    db.resolveLinks();
    void idTarget;
  });

  afterAll(() => {
    db?.close();
  });

  it("returns all outgoing links including broken ones", () => {
    expect(db.getOutgoingLinks("source.md")).toHaveLength(2);
  });

  it("resolved link carries the target path", () => {
    const links = db.getOutgoingLinks("source.md");
    const resolved = links.find((l) => l.targetTitle === "target");
    expect(resolved?.targetPath).toBe("target.md");
  });

  it("broken link has no target path", () => {
    const links = db.getOutgoingLinks("source.md");
    const broken = links.find((l) => l.targetTitle === "ghost-page");
    expect(broken?.targetPath == null).toBe(true);
  });

  it("carries the line number and context snippet", () => {
    const links = db.getOutgoingLinks("source.md");
    const resolved = links.find((l) => l.targetTitle === "target");
    expect(resolved?.lineNumber).toBe(5);
    expect(resolved?.context).toBe("see [[target]]");
  });

  it("returns empty array for a document with no outgoing links", () => {
    expect(db.getOutgoingLinks("target.md")).toHaveLength(0);
  });

  it("returns empty array for an unknown document", () => {
    expect(db.getOutgoingLinks("totally-unknown.md")).toHaveLength(0);
  });
});

// ── getUnlinkedReferences ─────────────────────────────────────────────────────

describe("GraphDatabase.getUnlinkedReferences", () => {
  let db: GraphDatabase;

  beforeAll(async () => {
    db = await openDb(makeWs());
    db.clearAllDocuments();

    const idAuth = db.upsertDocument("auth.md", "Authentication", "ha");
    const idMentions = db.upsertDocument("mentions.md", "Mentions", "hm");
    const idLinked = db.upsertDocument("linked.md", "Linked", "hl");
    const idUnrelated = db.upsertDocument("unrelated.md", "Unrelated", "hu");

    // mentions.md body contains "Authentication" but has no wikilink
    db.upsertFts(
      idMentions,
      "Mentions",
      "Authentication is crucial for API security.",
    );
    // linked.md has a wikilink to auth.md AND mentions the title in body
    db.upsertFts(idLinked, "Linked", "See Authentication for details.");
    db.insertLink(idLinked, "Authentication", 1, "See Authentication");
    // unrelated.md has neither
    db.upsertFts(idUnrelated, "Unrelated", "Nothing about auth here.");
    db.resolveLinks();
    void idAuth;
  });

  afterAll(() => {
    db?.close();
  });

  it("returns docs that mention the title without a wikilink", () => {
    const refs = db.getUnlinkedReferences("auth.md");
    const paths = refs.map((r) => r.sourcePath);
    expect(paths).toContain("mentions.md");
  });

  it("excludes docs that already have a resolved wikilink to the doc", () => {
    const refs = db.getUnlinkedReferences("auth.md");
    const paths = refs.map((r) => r.sourcePath);
    expect(paths).not.toContain("linked.md");
  });

  it("excludes unrelated docs that do not mention the title", () => {
    const refs = db.getUnlinkedReferences("auth.md");
    const paths = refs.map((r) => r.sourcePath);
    expect(paths).not.toContain("unrelated.md");
  });

  it("returns empty array for a document with no title (empty title guard)", () => {
    // Document with empty title should return no unlinked refs
    const ws2 = makeWs();
    const db2 = new GraphDatabase({
      getConfig: () => ({ fullTextSearch: true, linkGuardianIgnore: "" }),
    });
    void db2.open(ws2).then(() => {
      const id = db2.upsertDocument("no-title.md", "", "nt");
      db2.upsertFts(id, "", "some content");
      const refs = db2.getUnlinkedReferences("no-title.md");
      expect(refs).toHaveLength(0);
      db2.close();
    });
  });
});

// ── Tag persistence round-trip ────────────────────────────────────────────────

describe("GraphDatabase — tag persistence across sessions", () => {
  it("tags survive saveNow + close + reopen", async () => {
    const ws = makeWs();

    const db1 = await openDb(ws);
    db1.clearAllDocuments();
    const id = db1.upsertDocument("persist.md", "Persist", "ph");
    db1.insertTag(id, "persistent-tag", "inline");
    db1.insertTag(id, "another-tag", "frontmatter");
    db1.saveNow();
    db1.close();

    const db2 = await openDb(ws);
    const tags = db2.getTagsForDocument("persist.md");
    expect(tags).toContain("persistent-tag");
    expect(tags).toContain("another-tag");
    db2.close();
  });

  it("getDocsForTag works after loading from disk", async () => {
    const ws = makeWs();

    const db1 = await openDb(ws);
    db1.clearAllDocuments();
    const id = db1.upsertDocument("tagged.md", "Tagged", "th");
    db1.insertTag(id, "disk-tag", "inline");
    db1.saveNow();
    db1.close();

    const db2 = await openDb(ws);
    const results = db2.getDocsForTag("disk-tag");
    expect(results).toHaveLength(1);
    expect(results[0].path).toBe("tagged.md");
    db2.close();
  });

  it("FTS body survives saveNow and reload — getDocumentHeadings still works", async () => {
    const ws = makeWs();

    const db1 = await openDb(ws);
    db1.clearAllDocuments();
    const id = db1.upsertDocument("headings.md", "Headings", "hh");
    db1.upsertFts(id, "Headings", "## Chapter One\n### Sub A\n## Chapter Two");
    db1.saveNow();
    db1.close();

    const db2 = await openDb(ws);
    const headings = db2.getDocumentHeadings("headings.md");
    const labels = headings.map((h) => h.label);
    expect(labels).toContain("Chapter One");
    expect(labels).toContain("Sub A");
    expect(labels).toContain("Chapter Two");
    db2.close();
  });

  it("multiple documents with overlapping tags all survive", async () => {
    const ws = makeWs();

    const db1 = await openDb(ws);
    db1.clearAllDocuments();
    const idX = db1.upsertDocument("x.md", "X", "hx");
    const idY = db1.upsertDocument("y.md", "Y", "hy");
    db1.insertTag(idX, "shared", "inline");
    db1.insertTag(idY, "shared", "inline");
    db1.saveNow();
    db1.close();

    const db2 = await openDb(ws);
    const results = db2.getDocsForTag("shared");
    expect(results).toHaveLength(2);
    db2.close();
  });
});

// ── Schema version migration ──────────────────────────────────────────────────

describe("GraphDatabase — schema version migration", () => {
  function writeGraphJson(ws: string, version: number, hash: string): void {
    const flowDir = flowDirFor(ws);
    fs.mkdirSync(flowDir, { recursive: true });
    fs.writeFileSync(
      path.join(flowDir, "graph.json"),
      JSON.stringify({
        meta: {
          version,
          generator: "test",
          workspace: ws,
          generated: new Date().toISOString(),
          documentCount: 1,
          linkCount: 0,
          brokenLinkCount: 0,
          tagCount: 0,
          orphanCount: 0,
        },
        documents: {
          "notes/doc.md": {
            title: "Doc",
            hash,
            indexed: new Date().toISOString(),
            tags: ["old-tag"],
            properties: {},
            outgoing: [],
            incoming: [],
          },
        },
        tagIndex: { "old-tag": ["notes/doc.md"] },
        orphans: [],
        brokenLinks: [],
      }),
    );
  }

  it("zeroes hashes when persisted version < 9 (current GRAPH_SCHEMA_VERSION)", async () => {
    const ws = makeWs();
    writeGraphJson(ws, 4, "real-hash-abc");
    const db = await openDb(ws);
    // Hash must be empty so the file will be re-parsed by the indexer
    expect(db.getDocumentHash("notes/doc.md")).toBe("");
    db.close();
  });

  it("zeroes hashes for version 5 (below current)", async () => {
    const ws = makeWs();
    writeGraphJson(ws, 5, "real-hash-xyz");
    const db = await openDb(ws);
    expect(db.getDocumentHash("notes/doc.md")).toBe("");
    db.close();
  });

  it("zeroes hashes for version 6", async () => {
    const ws = makeWs();
    writeGraphJson(ws, 6, "real-hash-def");
    const db = await openDb(ws);
    expect(db.getDocumentHash("notes/doc.md")).toBe("");
    db.close();
  });

  it("zeroes hashes for version 7 (one below current: wikilink targets keep their folder in v8)", async () => {
    const ws = makeWs();
    writeGraphJson(ws, 7, "real-hash-v7");
    const db = await openDb(ws);
    expect(db.getDocumentHash("notes/doc.md")).toBe("");
    db.close();
  });

  it("zeroes hashes for version 8 (one below current: code-span links were indexed in v8)", async () => {
    const ws = makeWs();
    writeGraphJson(ws, 8, "real-hash-v8");
    const db = await openDb(ws);
    expect(db.getDocumentHash("notes/doc.md")).toBe("");
    db.close();
  });

  it("zeroes hashes for version 11 (typed properties need a v12 reparse)", async () => {
    const ws = makeWs();
    writeGraphJson(ws, 11, "real-hash-v11");
    const db = await openDb(ws);
    expect(db.getDocumentHash("notes/doc.md")).toBe("");
    db.close();
  });

  it("preserves hashes when persisted version == 12 (current)", async () => {
    const ws = makeWs();
    writeGraphJson(ws, 12, "stable-hash");
    const db = await openDb(ws);
    expect(db.getDocumentHash("notes/doc.md")).toBe("stable-hash");
    db.close();
  });

  it("loads tags from a current-version graph.json without re-indexing", async () => {
    const ws = makeWs();
    const flowDir = flowDirFor(ws);
    fs.mkdirSync(flowDir, { recursive: true });
    fs.writeFileSync(
      path.join(flowDir, "graph.json"),
      JSON.stringify({
        meta: {
          version: 7,
          generator: "test",
          workspace: ws,
          generated: new Date().toISOString(),
          documentCount: 1,
          linkCount: 0,
          brokenLinkCount: 0,
          tagCount: 2,
          orphanCount: 0,
        },
        documents: {
          "loaded.md": {
            title: "Loaded",
            hash: "abc",
            indexed: new Date().toISOString(),
            tags: ["project", "active"],
            properties: {},
            outgoing: [],
            incoming: [],
          },
        },
        tagIndex: { project: ["loaded.md"], active: ["loaded.md"] },
        orphans: [],
        brokenLinks: [],
      }),
    );

    const db = await openDb(ws);
    expect(db.getDocsForTag("project")).toHaveLength(1);
    expect(db.getDocsForTag("active")).toHaveLength(1);
    expect(db.getDocsForTag("project")[0].path).toBe("loaded.md");
    db.close();
  });

  it("stale-version graph resets document count to trigger re-parse", async () => {
    const ws = makeWs();
    writeGraphJson(ws, 3, "old-hash");
    const db = await openDb(ws);
    // Document is still present (loaded from JSON), but hash is zeroed
    expect(db.getDocumentByPath("notes/doc.md")).not.toBeNull();
    expect(db.getDocumentHash("notes/doc.md")).toBe("");
    db.close();
  });
});

// ── reload() ─────────────────────────────────────────────────────────────────

describe("GraphDatabase.reload", () => {
  it("picks up an externally written graph.json without close/reopen", async () => {
    const ws = makeWs();
    const db = await openDb(ws);
    db.clearAllDocuments();
    db.upsertDocument("original.md", "Original", "o1");
    db.saveNow();

    // Simulate external agent writing a new graph.json
    const flowDir = flowDirFor(ws);
    fs.writeFileSync(
      path.join(flowDir, "graph.json"),
      JSON.stringify({
        meta: {
          version: 7,
          generator: "external-agent",
          workspace: ws,
          generated: new Date().toISOString(),
          documentCount: 1,
          linkCount: 0,
          brokenLinkCount: 0,
          tagCount: 1,
          orphanCount: 0,
        },
        documents: {
          "externally-added.md": {
            title: "External",
            hash: "ext",
            indexed: new Date().toISOString(),
            tags: ["ext-tag"],
            properties: {},
            outgoing: [],
            incoming: [],
          },
        },
        tagIndex: { "ext-tag": ["externally-added.md"] },
        orphans: [],
        brokenLinks: [],
      }),
    );

    await db.reload();
    expect(db.getDocumentByPath("externally-added.md")).not.toBeNull();
    expect(db.getDocsForTag("ext-tag")).toHaveLength(1);
    // Original doc is gone (not in the new JSON)
    expect(db.getDocumentByPath("original.md")).toBeNull();
    db.close();
  });

  it("after reload, headings from externally written FTS are NOT available (search.json separate)", async () => {
    // getDocumentHeadings reads ftsData which is loaded from search.json.
    // reload() re-reads graph.json (docs + links + tags) but NOT search.json —
    // so headings from an external write won't appear until search.json is also updated.
    // This test verifies the boundary is respected.
    const ws = makeWs();
    const db = await openDb(ws);
    db.clearAllDocuments();
    db.saveNow();

    const flowDir = flowDirFor(ws);
    fs.writeFileSync(
      path.join(flowDir, "graph.json"),
      JSON.stringify({
        meta: {
          version: 7,
          generator: "test",
          workspace: ws,
          generated: new Date().toISOString(),
          documentCount: 1,
          linkCount: 0,
          brokenLinkCount: 0,
          tagCount: 0,
          orphanCount: 0,
        },
        documents: {
          "ext.md": {
            title: "External",
            hash: "h",
            indexed: new Date().toISOString(),
            tags: [],
            properties: {},
            outgoing: [],
            incoming: [],
          },
        },
        tagIndex: {},
        orphans: [],
        brokenLinks: [],
      }),
    );

    await db.reload();
    // FTS was never written for this doc, so no headings
    expect(db.getDocumentHeadings("ext.md")).toHaveLength(0);
    db.close();
  });
});

// ── getAllTags ordering and counts ────────────────────────────────────────────

describe("GraphDatabase.getAllTags", () => {
  let db: GraphDatabase;

  beforeAll(async () => {
    db = await openDb(makeWs());
    db.clearAllDocuments();

    const ids = [
      db.upsertDocument("t1.md", "T1", "h1"),
      db.upsertDocument("t2.md", "T2", "h2"),
      db.upsertDocument("t3.md", "T3", "h3"),
      db.upsertDocument("t4.md", "T4", "h4"),
    ];

    // "popular" appears in 3 docs, "common" in 2, "rare" in 1
    db.insertTag(ids[0], "popular", "inline");
    db.insertTag(ids[1], "popular", "inline");
    db.insertTag(ids[2], "popular", "inline");
    db.insertTag(ids[0], "common", "inline");
    db.insertTag(ids[1], "common", "frontmatter");
    db.insertTag(ids[3], "rare", "inline");
  });

  afterAll(() => {
    db?.close();
  });

  it("returns all distinct tags", () => {
    const tagNames = db.getAllTags().map((t) => t.tag);
    expect(tagNames).toContain("popular");
    expect(tagNames).toContain("common");
    expect(tagNames).toContain("rare");
  });

  it("reports correct count for each tag", () => {
    const byTag = Object.fromEntries(
      db.getAllTags().map((t) => [t.tag, t.count]),
    );
    expect(byTag["popular"]).toBe(3);
    expect(byTag["common"]).toBe(2);
    expect(byTag["rare"]).toBe(1);
  });

  it("orders tags by descending count", () => {
    const tags = db.getAllTags();
    for (let i = 1; i < tags.length; i++) {
      expect(tags[i - 1].count).toBeGreaterThanOrEqual(tags[i].count);
    }
  });

  it("returns empty array when no documents are tagged", async () => {
    const emptyDb = await openDb(makeWs());
    emptyDb.clearAllDocuments();
    emptyDb.upsertDocument("untagged.md", "Untagged", "u");
    expect(emptyDb.getAllTags()).toHaveLength(0);
    emptyDb.close();
  });
});

// ── pruneDeletedDocuments cleans up dependent state ──────────────────────────

describe("GraphDatabase.pruneDeletedDocuments — cascading cleanup", () => {
  it("removes tags and FTS for pruned documents", async () => {
    const ws = makeWs();
    const db = await openDb(ws);
    db.clearAllDocuments();

    const id = db.upsertDocument("to-prune.md", "To Prune", "ph");
    db.insertTag(id, "prune-tag", "inline");
    db.upsertFts(id, "To Prune", "## Heading\nContent");

    // Keep nothing — prune everything
    db.pruneDeletedDocuments(new Set());

    expect(db.getDocumentByPath("to-prune.md")).toBeNull();
    expect(db.getDocsForTag("prune-tag")).toHaveLength(0);
    expect(db.getDocumentHeadings("to-prune.md")).toHaveLength(0);
    db.close();
  });

  it("preserves kept documents and their tags", async () => {
    const ws = makeWs();
    const db = await openDb(ws);
    db.clearAllDocuments();

    const keepId = db.upsertDocument("keep.md", "Keep", "kh");
    const dropId = db.upsertDocument("drop.md", "Drop", "dh");
    db.insertTag(keepId, "keep-tag", "inline");
    db.insertTag(dropId, "drop-tag", "inline");

    db.pruneDeletedDocuments(new Set(["keep.md"]));

    expect(db.getDocumentByPath("keep.md")).not.toBeNull();
    expect(db.getDocsForTag("keep-tag")).toHaveLength(1);
    expect(db.getDocumentByPath("drop.md")).toBeNull();
    expect(db.getDocsForTag("drop-tag")).toHaveLength(0);
    db.close();
  });
});

// ── backlink resolution ───────────────────────────────────────────────────────

describe("GraphDatabase link resolution — rank-based matching", () => {
  let db: GraphDatabase;

  beforeAll(async () => {
    db = await openDb(makeWs());
    db.clearAllDocuments();

    // Create three docs: source links to "guide" by title,
    // which could match either "guide.md" or "guide-old.md"
    db.upsertDocument("guide.md", "Guide", "hg");
    db.upsertDocument("guide-old.md", "Guide Old", "hgo");
    const srcId = db.upsertDocument("source.md", "Source", "hs");
    db.insertLink(srcId, "guide", 1, "see guide");
    db.resolveLinks();
  });

  afterAll(() => {
    db?.close();
  });

  it("getBacklinks returns source doc as backlink of resolved target", () => {
    const backlinks = db.getBacklinks("guide.md");
    expect(backlinks.some((b) => b.sourcePath === "source.md")).toBe(true);
  });

  it("does not register false backlink on the non-matching doc", () => {
    const backlinks = db.getBacklinks("guide-old.md");
    expect(backlinks.some((b) => b.sourcePath === "source.md")).toBe(false);
  });

  it("fully-qualified path [[folder/note]] link resolves correctly", async () => {
    const db2 = await openDb(makeWs());
    db2.clearAllDocuments();
    db2.upsertDocument("docs/design.md", "Design", "hd");
    const srcId2 = db2.upsertDocument("index.md", "Index", "hi");
    db2.insertLink(srcId2, "docs/design", 1, "see design");
    db2.resolveLinks();

    const backlinks = db2.getBacklinks("docs/design.md");
    expect(backlinks.some((b) => b.sourcePath === "index.md")).toBe(true);
    db2.close();
  });
});
