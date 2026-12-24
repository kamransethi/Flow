/**
 * Integration tests for Link Health: broken link scanning and repair.
 *
 * Uses a real GraphDatabase instance with real temp files on disk.
 * No VS Code APIs — tests the data layer and pure repair logic directly.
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
import { GraphDatabase } from "../../../core/graph/database";
import { parseMarkdownFile } from "../../../core/graph/indexer";
import { rewriteMarkdownLinksInContent } from "../../../core/graph/markdownLinkRename";

// ── Temp workspace ────────────────────────────────────────────────────────────

const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "flow-link-health-"));
const WS = path.join(TMP_ROOT, "workspace");

beforeAll(() => {
  fs.mkdirSync(WS, { recursive: true });
});

afterAll(() => {
  try {
    fs.rmSync(TMP_ROOT, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
});

// ── Helpers ───────────────────────────────────────────────────────────────────

async function openDb(): Promise<GraphDatabase> {
  const db = new GraphDatabase();
  await db.open(WS);
  return db;
}

function indexDoc(db: GraphDatabase, relPath: string, content: string): number {
  const parsed = parseMarkdownFile(content, relPath);
  const docId = db.upsertDocument(relPath, parsed.title, "hash");
  db.clearLinksForDocument(docId);
  for (const link of parsed.links) {
    db.insertLink(docId, link.target, link.lineNumber, link.context);
  }
  return docId;
}

// ── Tests: getBrokenLinks ────────────────────────────────────────────────────

describe("GraphDatabase.getBrokenLinks", () => {
  let db: GraphDatabase;

  beforeEach(async () => {
    db = await openDb();
    db.clearAllDocuments();
  });

  afterAll(() => {
    db?.close();
  });

  it("returns empty array when all links resolve", () => {
    indexDoc(db, "a.md", "# A\n\n[[b]]");
    indexDoc(db, "b.md", "# B\n\nSome content.");
    db.resolveLinks();
    expect(db.getBrokenLinks()).toHaveLength(0);
  });

  it("returns broken wikilink when target does not exist", () => {
    indexDoc(db, "src.md", "# Source\n\nSee [[ghost-page]] for more.");
    db.resolveLinks();

    const broken = db.getBrokenLinks();
    expect(broken).toHaveLength(1);
    expect(broken[0].from).toBe("src.md");
    expect(broken[0].target).toContain("ghost-page");
    expect(broken[0].line).toBe(3);
  });

  it("returns broken relative markdown link when target does not exist", () => {
    indexDoc(
      db,
      "docs/source.md",
      "# Source\n\nSee [old page](./missing-page.md) here.",
    );
    db.resolveLinks();

    const broken = db.getBrokenLinks();
    expect(broken).toHaveLength(1);
    expect(broken[0].from).toBe("docs/source.md");
    expect(broken[0].target).toContain("missing-page");
  });

  it("distinguishes broken from resolved links in the same document", () => {
    indexDoc(db, "real.md", "# Real page");
    indexDoc(
      db,
      "mixed.md",
      "# Mixed\n\n[[real]] is fine. [[ghost]] is broken.",
    );
    db.resolveLinks();

    const broken = db.getBrokenLinks();
    const fromMixed = broken.filter(
      (b: { from: string }) => b.from === "mixed.md",
    );
    expect(fromMixed).toHaveLength(1);
    expect((fromMixed[0] as { target: string }).target).toContain("ghost");
  });

  it("returns multiple broken links from multiple source files", () => {
    indexDoc(db, "a.md", "# A\n\n[[missing-x]]");
    indexDoc(db, "b.md", "# B\n\n[[missing-y]]");
    indexDoc(db, "c.md", "# C\n\nAll good here.");
    db.resolveLinks();

    const broken = db.getBrokenLinks();
    expect(broken.length).toBeGreaterThanOrEqual(2);
    const sources = broken.map((b: { from: string }) => b.from);
    expect(sources).toContain("a.md");
    expect(sources).toContain("b.md");
    expect(sources).not.toContain("c.md");
  });

  it("results are sorted by source path then line number", () => {
    indexDoc(db, "z.md", "# Z\n\n[[ghost-z]]");
    indexDoc(db, "a.md", "# A\n\n[[ghost-a1]]\n\n[[ghost-a2]]");
    db.resolveLinks();

    const broken = db.getBrokenLinks();
    const fromA = broken.filter((b: { from: string }) => b.from === "a.md");
    expect((fromA[0] as { line: number }).line).toBeLessThan(
      (fromA[1] as { line: number }).line,
    );
    const firstA = broken.findIndex((b: { from: string }) => b.from === "a.md");
    const firstZ = broken.findIndex((b: { from: string }) => b.from === "z.md");
    expect(firstA).toBeLessThan(firstZ);
  });
});

// ── Tests: file repair (rewriteMarkdownLinksInContent on real temp files) ─────

describe("Markdown link repair on disk", () => {
  it("rewrites a broken relative link in a real file after a rename", async () => {
    const docsDir = path.join(WS, "repair-test");
    fs.mkdirSync(docsDir, { recursive: true });

    const sourcePath = path.join(docsDir, "source.md");
    const oldTargetPath = path.join(docsDir, "old-target.md");
    const newTargetPath = path.join(docsDir, "new-target.md");

    fs.writeFileSync(
      sourcePath,
      "# Source\n\nSee [old page](./old-target.md) and [also](./old-target.md#section).",
    );
    fs.writeFileSync(oldTargetPath, "# Old Target\n\nContent.");

    const original = fs.readFileSync(sourcePath, "utf-8");
    const updated = rewriteMarkdownLinksInContent(
      original,
      sourcePath,
      oldTargetPath,
      newTargetPath,
    );
    fs.writeFileSync(sourcePath, updated);

    const final = fs.readFileSync(sourcePath, "utf-8");
    expect(final).toContain("[old page](./new-target.md)");
    expect(final).toContain("[also](./new-target.md#section)");
    expect(final).not.toContain("old-target.md");
  });

  it("does not modify unrelated links in the same file", () => {
    const docsDir = path.join(WS, "mixed-links-test");
    fs.mkdirSync(docsDir, { recursive: true });

    const sourcePath = path.join(docsDir, "source.md");
    const oldTargetPath = path.join(docsDir, "old-target.md");
    const newTargetPath = path.join(docsDir, "new-target.md");

    const content = [
      "# Source",
      "",
      "See [old](./old-target.md) and [other](./unrelated.md).",
      "Also [ext](https://example.com) and [[wikilink]].",
    ].join("\n");

    const updated = rewriteMarkdownLinksInContent(
      content,
      sourcePath,
      oldTargetPath,
      newTargetPath,
    );

    expect(updated).toContain("[old](./new-target.md)");
    expect(updated).toContain("[other](./unrelated.md)");
    expect(updated).toContain("[ext](https://example.com)");
    expect(updated).toContain("[[wikilink]]");
  });
});

// ── Tests: full broken-link lifecycle ────────────────────────────────────────

describe("Full broken-link lifecycle", () => {
  it("link appears broken, re-indexing the target resolves it", async () => {
    const db = await openDb();
    db.clearAllDocuments();

    indexDoc(db, "notes/source.md", "# Source\n\n[[vanished-note]]");
    db.resolveLinks();

    const before = db.getBrokenLinks();
    expect(
      before.some((b: { target: string }) =>
        b.target.includes("vanished-note"),
      ),
    ).toBe(true);

    // Target file appears — re-index it
    indexDoc(db, "notes/vanished-note.md", "# Vanished Note\n\nNow exists.");
    db.resolveLinks();

    const after = db.getBrokenLinks();
    expect(
      after.some((b: { target: string }) => b.target.includes("vanished-note")),
    ).toBe(false);

    db.close();
  });
});
