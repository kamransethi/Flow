/**
 * End-to-end indexer pipeline tests
 *
 * Tests the EXACT pipeline that indexMarkdownFileForWikilinks executes after
 * the tag-storage bug fix (June 2026): parse → store links + tags + FTS → query.
 *
 * Key invariant: after running the pipeline for a file containing #tags, those
 * tags MUST be retrievable via getDocsForTag() — the bug was that tags were
 * parsed but never stored in the database.
 *
 * Also covers: FTS body storage for heading extraction, multi-doc tag queries,
 * hash-based skip logic, re-indexing with changed content, and multi-workspace
 * tag isolation.
 */

import {
  describe,
  it,
  expect,
  beforeAll,
  beforeEach,
  afterAll,
} from "@jest/globals";
import * as os from "os";
import * as path from "path";
import * as fs from "fs";
import * as crypto from "crypto";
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
  parseMarkdownFile,
  storeDocumentData,
  indexDocumentContent,
} from "../../../core/graph/indexer";

// ── Helpers ───────────────────────────────────────────────────────────────────

const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "flow-pipeline-"));

afterAll(() => {
  try {
    fs.rmSync(TMP_ROOT, { recursive: true, force: true });
  } catch {
    /* ignore */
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

/** Canonical indexing pipeline via the shared indexDocumentContent helper. */
function indexContent(
  db: GraphDatabase,
  relPath: string,
  content: string,
): void {
  const hash = crypto.createHash("sha256").update(content).digest("hex");
  indexDocumentContent(db, relPath, content, hash, false);
}

// ── Tag storage pipeline (the bug we fixed) ───────────────────────────────────

describe("indexer pipeline: tag storage", () => {
  let db: GraphDatabase;

  beforeAll(async () => {
    db = await openDb(makeWs());
    db.clearAllDocuments();
    indexContent(
      db,
      "doc-with-tags.md",
      "# My Note\n\nThis has a #temp tag.\n",
    );
  });

  afterAll(() => {
    db?.close();
  });

  it("getDocsForTag returns the doc after indexing — the core bug fix", () => {
    const results = db.getDocsForTag("temp");
    expect(results).toHaveLength(1);
    expect(results[0].path).toBe("doc-with-tags.md");
  });

  it("tag stored without the leading # character", () => {
    // Tags are stored as 'temp', not '#temp'
    const results = db.getDocsForTag("temp");
    expect(results.some((r) => r.path === "doc-with-tags.md")).toBe(true);
    // Must NOT be findable via the '#' prefix
    expect(db.getDocsForTag("#temp")).toHaveLength(0);
  });

  it("getTagsForDocument lists tags for the indexed doc", () => {
    const tags = db.getTagsForDocument("doc-with-tags.md");
    expect(tags).toContain("temp");
  });

  it("getAllTags includes the indexed tag", () => {
    const allTags = db.getAllTags().map((t) => t.tag);
    expect(allTags).toContain("temp");
  });
});

// ── Multi-doc tag queries (the cross-doc awareness test) ─────────────────────

describe("indexer pipeline: multiple docs sharing a tag", () => {
  let db: GraphDatabase;

  beforeAll(async () => {
    db = await openDb(makeWs());
    db.clearAllDocuments();
    indexContent(db, "alpha.md", "# Alpha\n\nThis is #temp work.\n");
    indexContent(db, "beta.md", "# Beta\n\nAlso tagged #temp here.\n");
    indexContent(db, "gamma.md", "# Gamma\n\nNo temp tag, only #archive.\n");
  });

  afterAll(() => {
    db?.close();
  });

  it("returns both docs tagged with #temp", () => {
    const results = db.getDocsForTag("temp");
    expect(results).toHaveLength(2);
    const paths = results.map((r) => r.path);
    expect(paths).toContain("alpha.md");
    expect(paths).toContain("beta.md");
  });

  it("does not include docs with a different tag", () => {
    const results = db.getDocsForTag("temp");
    const paths = results.map((r) => r.path);
    expect(paths).not.toContain("gamma.md");
  });

  it("returns only gamma.md for its unique tag", () => {
    const results = db.getDocsForTag("archive");
    expect(results).toHaveLength(1);
    expect(results[0].path).toBe("gamma.md");
  });

  it("returns empty array for a tag no doc has", () => {
    expect(db.getDocsForTag("nonexistent-xyz")).toHaveLength(0);
  });
});

// ── Frontmatter tags pipeline ─────────────────────────────────────────────────

describe("indexer pipeline: frontmatter tags stored and queryable", () => {
  let db: GraphDatabase;

  beforeAll(async () => {
    db = await openDb(makeWs());
    db.clearAllDocuments();
    indexContent(
      db,
      "fm-tagged.md",
      `---\ntitle: FM Tagged\ntags: [project, active]\n---\n\nBody content here.\n`,
    );
    indexContent(
      db,
      "fm-and-inline.md",
      `---\ntags: [project]\n---\n\nInline tag #runtime here.\n`,
    );
  });

  afterAll(() => {
    db?.close();
  });

  it("frontmatter tags are retrievable via getDocsForTag", () => {
    const results = db.getDocsForTag("project");
    const paths = results.map((r) => r.path);
    expect(paths).toContain("fm-tagged.md");
    expect(paths).toContain("fm-and-inline.md");
  });

  it("frontmatter-only tags appear in getTagsForDocument", () => {
    const tags = db.getTagsForDocument("fm-tagged.md");
    expect(tags).toContain("active");
  });

  it("inline tags from frontmatter-bearing docs are also stored", () => {
    const results = db.getDocsForTag("runtime");
    expect(results.some((r) => r.path === "fm-and-inline.md")).toBe(true);
  });

  it("deduplication: doc appears only once even if tag is in frontmatter AND body", () => {
    indexContent(
      db,
      "dedup.md",
      `---\ntags: [shared]\n---\n\n#shared is also inline.\n`,
    );
    const results = db.getDocsForTag("shared");
    const fromDedup = results.filter((r) => r.path === "dedup.md");
    expect(fromDedup).toHaveLength(1);
  });
});

// ── FTS / heading pipeline ────────────────────────────────────────────────────

describe("indexer pipeline: FTS body stored for heading extraction", () => {
  let db: GraphDatabase;

  beforeAll(async () => {
    db = await openDb(makeWs());
    db.clearAllDocuments();
    indexContent(
      db,
      "rich-headings.md",
      "# Chapter One\n\nContent.\n\n## Section 1.1\n\nMore.\n\n### Deep\n\nDeepest.\n",
    );
    indexContent(db, "no-headings.md", "Just plain text, no headings.");
  });

  afterAll(() => {
    db?.close();
  });

  it("getDocumentHeadings returns H1 after pipeline", () => {
    const headings = db.getDocumentHeadings("rich-headings.md");
    expect(
      headings.some((h) => h.label === "Chapter One" && h.level === 1),
    ).toBe(true);
  });

  it("getDocumentHeadings returns H2 after pipeline", () => {
    const headings = db.getDocumentHeadings("rich-headings.md");
    expect(
      headings.some((h) => h.label === "Section 1.1" && h.level === 2),
    ).toBe(true);
  });

  it("getDocumentHeadings returns H3 after pipeline", () => {
    const headings = db.getDocumentHeadings("rich-headings.md");
    expect(headings.some((h) => h.label === "Deep" && h.level === 3)).toBe(
      true,
    );
  });

  it("headings are in document order", () => {
    const headings = db.getDocumentHeadings("rich-headings.md");
    expect(headings[0].label).toBe("Chapter One");
    expect(headings[1].label).toBe("Section 1.1");
    expect(headings[2].label).toBe("Deep");
  });

  it("returns empty array for doc with no headings", () => {
    expect(db.getDocumentHeadings("no-headings.md")).toHaveLength(0);
  });
});

// ── Hash-based skip logic ─────────────────────────────────────────────────────

describe("indexer pipeline: hash-based skip logic", () => {
  let db: GraphDatabase;

  beforeEach(async () => {
    db = await openDb(makeWs());
    db.clearAllDocuments();
  });

  afterAll(() => {
    db?.close();
  });

  it("indexing the same content twice does not duplicate tags", () => {
    const content = "# Note\n\n#my-tag here.\n";
    const hash = crypto.createHash("sha256").update(content).digest("hex");

    // First index
    indexContent(db, "same.md", content);
    // Second index (same content — in real code, hash check would skip this,
    // but here we call directly to verify clearTagsForDocument prevents accumulation)
    const parsed = parseMarkdownFile(content, "same.md");
    const docId = db.upsertDocument("same.md", parsed.title, hash);
    db.clearTagsForDocument(docId);
    for (const tag of parsed.tags) {
      db.insertTag(docId, tag.tag, tag.source);
    }

    // Must not have duplicated tags
    const tags = db.getTagsForDocument("same.md");
    const myTag = tags.filter((t) => t === "my-tag");
    expect(myTag).toHaveLength(1);
  });

  it("re-index with changed content stores new tags and removes old ones", () => {
    // Initial index with old tag
    indexContent(db, "evolving.md", "# Note\n\n#old-tag here.\n");
    expect(db.getDocsForTag("old-tag")).toHaveLength(1);

    // Re-index with new content (different hash → triggers re-parse)
    indexContent(db, "evolving.md", "# Note\n\n#new-tag now.\n");

    expect(db.getDocsForTag("new-tag")).toHaveLength(1);
    expect(db.getDocsForTag("old-tag")).toHaveLength(0);
  });

  it("re-index updates FTS body so headings reflect new content", () => {
    indexContent(db, "morphing.md", "## Original Section\n\nContent.\n");
    expect(
      db
        .getDocumentHeadings("morphing.md")
        .some((h) => h.label === "Original Section"),
    ).toBe(true);

    indexContent(db, "morphing.md", "## Revised Section\n\nUpdated.\n");
    const headings = db.getDocumentHeadings("morphing.md");
    expect(headings.some((h) => h.label === "Revised Section")).toBe(true);
    expect(headings.every((h) => h.label !== "Original Section")).toBe(true);
  });
});

// ── Backlink pipeline ─────────────────────────────────────────────────────────

describe("indexer pipeline: backlinks after full indexing", () => {
  let db: GraphDatabase;

  beforeAll(async () => {
    db = await openDb(makeWs());
    db.clearAllDocuments();
    indexContent(db, "target.md", "# Target\n\nThis is the target document.\n");
    indexContent(db, "source.md", "# Source\n\nSee [[target]] for details.\n");
    indexContent(
      db,
      "also-source.md",
      "# Also Source\n\nAlso links to [[target]].\n",
    );
    db.resolveLinks();
  });

  afterAll(() => {
    db?.close();
  });

  it("target.md has backlinks from source.md", () => {
    const backlinks = db.getBacklinks("target.md");
    expect(backlinks.some((b) => b.sourcePath === "source.md")).toBe(true);
  });

  it("target.md has backlinks from also-source.md", () => {
    const backlinks = db.getBacklinks("target.md");
    expect(backlinks.some((b) => b.sourcePath === "also-source.md")).toBe(true);
  });

  it("source.md has no backlinks (nothing links to it)", () => {
    expect(db.getBacklinks("source.md")).toHaveLength(0);
  });

  it("getLinkCount is non-zero after resolving links", () => {
    expect(db.getLinkCount()).toBeGreaterThanOrEqual(2);
  });

  it("getBrokenLinks is empty when all links resolve", () => {
    expect(db.getBrokenLinks()).toHaveLength(0);
  });
});

// ── Backlink + tag combination ────────────────────────────────────────────────

describe("indexer pipeline: tags and backlinks coexist correctly", () => {
  let db: GraphDatabase;

  beforeAll(async () => {
    db = await openDb(makeWs());
    db.clearAllDocuments();
    indexContent(
      db,
      "hub.md",
      "---\ntags: [project]\n---\n\n# Hub\n\nThe central hub. #active\n",
    );
    indexContent(
      db,
      "spoke.md",
      "# Spoke\n\nSee [[hub]] for the hub. #project\n",
    );
    db.resolveLinks();
  });

  afterAll(() => {
    db?.close();
  });

  it("hub.md appears in getDocsForTag('project') from frontmatter", () => {
    const results = db.getDocsForTag("project");
    expect(results.some((r) => r.path === "hub.md")).toBe(true);
  });

  it("spoke.md appears in getDocsForTag('project') from inline tag", () => {
    const results = db.getDocsForTag("project");
    expect(results.some((r) => r.path === "spoke.md")).toBe(true);
  });

  it("hub.md receives backlink from spoke.md", () => {
    const backlinks = db.getBacklinks("hub.md");
    expect(backlinks.some((b) => b.sourcePath === "spoke.md")).toBe(true);
  });

  it("both tag query and backlink query return consistent results simultaneously", () => {
    const tagResults = db.getDocsForTag("active");
    const backlinks = db.getBacklinks("hub.md");
    expect(tagResults.some((r) => r.path === "hub.md")).toBe(true);
    expect(backlinks.some((b) => b.sourcePath === "spoke.md")).toBe(true);
  });
});

// ── Multi-workspace isolation ─────────────────────────────────────────────────

describe("indexer pipeline: workspace isolation", () => {
  it("tags indexed in workspace A are not visible in workspace B's database", async () => {
    const wsA = makeWs();
    const wsB = makeWs();

    const dbA = await openDb(wsA);
    const dbB = await openDb(wsB);

    dbA.clearAllDocuments();
    dbB.clearAllDocuments();

    indexContent(dbA, "note.md", "# A Note\n\n#workspace-a-tag here.\n");
    indexContent(dbB, "note.md", "# B Note\n\n#workspace-b-tag here.\n");

    // Each workspace only sees its own tags
    expect(dbA.getDocsForTag("workspace-a-tag")).toHaveLength(1);
    expect(dbA.getDocsForTag("workspace-b-tag")).toHaveLength(0);
    expect(dbB.getDocsForTag("workspace-b-tag")).toHaveLength(1);
    expect(dbB.getDocsForTag("workspace-a-tag")).toHaveLength(0);

    dbA.close();
    dbB.close();
  });

  it("same tag in two workspaces yields independent results per database", async () => {
    const wsA = makeWs();
    const wsB = makeWs();

    const dbA = await openDb(wsA);
    const dbB = await openDb(wsB);

    dbA.clearAllDocuments();
    dbB.clearAllDocuments();

    indexContent(dbA, "x.md", "# X\n\n#shared-tag.\n");
    indexContent(dbA, "y.md", "# Y\n\n#shared-tag.\n");
    indexContent(dbB, "z.md", "# Z\n\n#shared-tag.\n");

    expect(dbA.getDocsForTag("shared-tag")).toHaveLength(2);
    expect(dbB.getDocsForTag("shared-tag")).toHaveLength(1);

    dbA.close();
    dbB.close();
  });
});

// ── Persistence of the pipeline output ───────────────────────────────────────

describe("indexer pipeline: persistence round-trip", () => {
  it("tags indexed via pipeline survive saveNow + close + reopen", async () => {
    const ws = makeWs();
    const db1 = await openDb(ws);
    db1.clearAllDocuments();

    indexContent(db1, "saved.md", "# Saved\n\n#persist-tag inline.\n");
    db1.resolveLinks();
    db1.saveNow();
    db1.close();

    const db2 = await openDb(ws);
    const results = db2.getDocsForTag("persist-tag");
    expect(results).toHaveLength(1);
    expect(results[0].path).toBe("saved.md");
    db2.close();
  });

  it("headings indexed via pipeline survive saveNow + close + reopen", async () => {
    const ws = makeWs();
    const db1 = await openDb(ws);
    db1.clearAllDocuments();

    indexContent(
      db1,
      "headings-persist.md",
      "# Big Heading\n\n## Sub Heading\n\nContent.",
    );
    db1.saveNow();
    db1.close();

    const db2 = await openDb(ws);
    const headings = db2.getDocumentHeadings("headings-persist.md");
    expect(headings.some((h) => h.label === "Big Heading")).toBe(true);
    expect(headings.some((h) => h.label === "Sub Heading")).toBe(true);
    db2.close();
  });

  it("multi-doc tags all persist after a single saveNow", async () => {
    const ws = makeWs();
    const db1 = await openDb(ws);
    db1.clearAllDocuments();

    indexContent(db1, "p1.md", "# P1\n\n#batch-tag.\n");
    indexContent(db1, "p2.md", "# P2\n\n#batch-tag.\n");
    indexContent(db1, "p3.md", "# P3\n\n#batch-tag.\n");
    db1.saveNow();
    db1.close();

    const db2 = await openDb(ws);
    expect(db2.getDocsForTag("batch-tag")).toHaveLength(3);
    db2.close();
  });
});

// ── File with only frontmatter ────────────────────────────────────────────────

describe("indexer pipeline: edge cases", () => {
  let db: GraphDatabase;

  beforeAll(async () => {
    db = await openDb(makeWs());
    db.clearAllDocuments();
  });

  afterAll(() => {
    db?.close();
  });

  it("indexes an empty file without throwing", () => {
    expect(() => indexContent(db, "empty.md", "")).not.toThrow();
  });

  it("empty file has no tags", () => {
    indexContent(db, "truly-empty.md", "");
    expect(db.getTagsForDocument("truly-empty.md")).toHaveLength(0);
  });

  it("file with only frontmatter tags stores tags correctly", () => {
    indexContent(
      db,
      "fm-only.md",
      `---\ntitle: FM Only\ntags: [project, active]\n---\n`,
    );
    expect(
      db.getDocsForTag("project").some((r) => r.path === "fm-only.md"),
    ).toBe(true);
    expect(
      db.getDocsForTag("active").some((r) => r.path === "fm-only.md"),
    ).toBe(true);
  });

  it("file with tags but no headings has empty getDocumentHeadings", () => {
    indexContent(db, "tags-no-headings.md", "Body with #tag but no heading.");
    expect(db.getDocumentHeadings("tags-no-headings.md")).toHaveLength(0);
  });

  it("file with headings but no tags has empty getTagsForDocument", () => {
    indexContent(
      db,
      "headings-no-tags.md",
      "## Only a Heading\n\nNo tags here.",
    );
    expect(db.getTagsForDocument("headings-no-tags.md")).toHaveLength(0);
    expect(
      db
        .getDocumentHeadings("headings-no-tags.md")
        .some((h) => h.label === "Only a Heading"),
    ).toBe(true);
  });

  it("very large doc with many tags indexes all of them", () => {
    const tags = Array.from({ length: 50 }, (_, i) => `#tag-${i}`).join(" ");
    indexContent(db, "large.md", `# Large\n\n${tags}\n`);
    const storedTags = db.getTagsForDocument("large.md");
    expect(storedTags.length).toBe(50);
  });
});

// ── storeDocumentData unit tests ──────────────────────────────────────────────

describe("storeDocumentData", () => {
  let db: GraphDatabase;

  beforeEach(async () => {
    db = await openDb(makeWs());
  });

  afterEach(() => db.close());

  it("stores links, tags, and FTS when includeProperties=false", () => {
    const parsed = parseMarkdownFile(
      "# Alpha\n\n#mytag\n\n[[beta]]\n",
      "alpha.md",
    );
    const docId = db.upsertDocument("alpha.md", parsed.title, "h1");
    storeDocumentData(db, docId, parsed, false, "alpha.md");

    expect(db.getOutgoingLinks("alpha.md")).toHaveLength(1);
    expect(db.getTagsForDocument("alpha.md")).toHaveLength(1);
    const ftsResult = db.search("Alpha");
    expect(ftsResult.some((r) => r.path === "alpha.md")).toBe(true);
  });

  it("includeProperties=false: tags and links still stored (properties path omitted)", () => {
    const parsed = parseMarkdownFile(
      "---\nstatus: draft\n---\n# Alpha\n\n#tagged [[link-target]]\n",
      "alpha.md",
    );
    const docId = db.upsertDocument("alpha.md", parsed.title, "h1");
    storeDocumentData(db, docId, parsed, false, "alpha.md");

    expect(db.getTagsForDocument("alpha.md")).toHaveLength(1);
    expect(db.getOutgoingLinks("alpha.md")).toHaveLength(1);
  });

  it("clears old data before storing new data (idempotent on re-index)", () => {
    const docId = db.upsertDocument("alpha.md", "Alpha", "h1");
    db.insertLink(docId, "old-target", 1, "old");
    db.insertTag(docId, "old-tag", "inline");

    const parsed = parseMarkdownFile(
      "# Alpha\n\n[[new-target]]\n#new-tag\n",
      "alpha.md",
    );
    storeDocumentData(db, docId, parsed, false, "alpha.md");

    const links = db.getOutgoingLinks("alpha.md");
    expect(links).toHaveLength(1);
    expect(links[0].targetTitle).toBe("new-target");
    expect(db.getTagsForDocument("alpha.md")).toHaveLength(1);
  });
});

// ── indexDocumentContent integration: refresh path stores all data ────────────

describe("indexDocumentContent refresh path", () => {
  let db: GraphDatabase;

  beforeEach(async () => {
    db = await openDb(makeWs());
  });

  afterEach(() => db.close());

  it("stores tags (fixes the refresh-path bug: was links-only)", () => {
    const content = "# Note\n\n#important #review\n\n[[other-note]]\n";
    const hash = crypto.createHash("sha256").update(content).digest("hex");
    indexDocumentContent(db, "note.md", content, hash, false);

    expect(db.getTagsForDocument("note.md")).toHaveLength(2);
    expect(db.getOutgoingLinks("note.md")).toHaveLength(1);
  });

  it("updates tags when content changes on re-index", () => {
    const v1 = "# Note\n\n#old-tag\n";
    indexDocumentContent(
      db,
      "note.md",
      v1,
      crypto.createHash("sha256").update(v1).digest("hex"),
      false,
    );
    expect(db.getTagsForDocument("note.md")).toHaveLength(1);

    const v2 = "# Note\n\n#new-tag #another-tag\n";
    indexDocumentContent(
      db,
      "note.md",
      v2,
      crypto.createHash("sha256").update(v2).digest("hex"),
      false,
    );
    const tags = db.getTagsForDocument("note.md");
    expect(tags).toHaveLength(2);
    expect(tags).not.toContain("old-tag");
  });
});
