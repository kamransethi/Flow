/**
 * Headings stored in the graph (spec 172 B1.5): with full-text search off
 * (the default) there are no bodies, so [[note#section]] suggestions, the
 * `#section` labels of flow_get_doc_links and Link Guardian's anchor check
 * read the headings the indexer stored in the graph.
 */

import { describe, it, expect, afterAll } from "@jest/globals";
import * as os from "os";
import * as path from "path";
import * as fs from "fs";
import { GraphDatabase } from "../../../core/graph/database";
import { indexDocumentContent } from "../../../core/graph/indexer";
import { resolveGraphJsonPath } from "../../../core/graph/storagePaths";
import { getDocLinks } from "../../../core/graph/queries/links";
import type { GraphSnapshot } from "../../../core/graph/types";
import { computeLinkHealth } from "../../../core/graph/linkHealth";

const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "flow-headings-"));
let wsCounter = 0;

function makeWs(): string {
  const ws = path.join(TMP_ROOT, `ws-${++wsCounter}`);
  fs.mkdirSync(ws, { recursive: true });
  return ws;
}

async function openDb(ws: string): Promise<GraphDatabase> {
  const db = new GraphDatabase();
  await db.open(ws);
  await db.whenSearchReady();
  return db;
}

const NOTE =
  "---\ntitle: Note\n---\n# Note\n\n## Getting Started\n\n```\n# not a heading\n```\n\n### Install\n";

afterAll(() => {
  fs.rmSync(TMP_ROOT, { recursive: true, force: true });
});

describe("headings in the graph", () => {
  it("are stored by the indexer and read with full-text search off", async () => {
    const db = await openDb(makeWs());
    db.clearAllDocuments();
    indexDocumentContent(db, "note.md", NOTE, "h1", true);
    expect(db.getDocumentBody("note.md")).toBeUndefined();
    expect(db.getDocumentHeadings("note.md")).toEqual([
      { label: "Note", level: 1 },
      { label: "Getting Started", level: 2 },
      { label: "Install", level: 3 },
    ]);
    expect(db.getStoredHeadings("note.md")?.map((h) => h.slug)).toEqual([
      "note",
      "getting-started",
      "install",
    ]);
    db.close();
  });

  it("round-trip through graph.json", async () => {
    const ws = makeWs();
    const db1 = await openDb(ws);
    db1.clearAllDocuments();
    indexDocumentContent(db1, "note.md", NOTE, "h1", true);
    indexDocumentContent(db1, "data.txt", "# not markdown", "h2", true);
    db1.saveNow();
    db1.close();

    const json = JSON.parse(
      fs.readFileSync(resolveGraphJsonPath(ws), "utf-8"),
    ) as GraphSnapshot;
    expect(json.documents["note.md"].headings).toEqual([
      { level: 1, text: "Note", slug: "note", line: 3 },
      { level: 2, text: "Getting Started", slug: "getting-started", line: 5 },
      { level: 3, text: "Install", slug: "install", line: 11 },
    ]);
    expect(json.documents["data.txt"].headings).toBeUndefined();

    const db2 = await openDb(ws);
    expect(db2.getDocumentHeadings("note.md").map((h) => h.label)).toEqual([
      "Note",
      "Getting Started",
      "Install",
    ]);
    expect(db2.getStoredHeadings("data.txt")).toBeUndefined();
    db2.close();
  });

  it("an old graph.json without headings still loads", async () => {
    const ws = makeWs();
    const db1 = await openDb(ws);
    db1.clearAllDocuments();
    indexDocumentContent(db1, "note.md", NOTE, "h1", true);
    db1.saveNow();
    db1.close();

    const file = resolveGraphJsonPath(ws);
    const json = JSON.parse(fs.readFileSync(file, "utf-8")) as GraphSnapshot;
    delete json.documents["note.md"].headings;
    fs.writeFileSync(file, JSON.stringify(json));

    const db2 = await openDb(ws);
    expect(db2.getAllDocuments().map((d) => d.path)).toEqual(["note.md"]);
    // Unknown (not "no headings"), so link health falls back to disk.
    expect(db2.getStoredHeadings("note.md")).toBeUndefined();
    expect(db2.getDocumentHeadings("note.md")).toEqual([]);
    db2.close();
  });
});

describe("getDocLinks with graph headings and no bodies", () => {
  const graph = {
    documents: {
      "a.md": {
        title: "A",
        hash: "",
        indexed: "",
        tags: [],
        properties: {},
        outgoing: [
          {
            target: "b.md",
            rawTarget: "b.md#getting-started",
            linkType: "markdown",
            to: "b.md",
            line: 1,
            text: "",
          },
          {
            target: "b.md",
            rawTarget: "b.md#Install",
            linkType: "markdown",
            to: "b.md",
            line: 2,
            text: "",
          },
          {
            target: "b.md",
            rawTarget: "b.md#nope",
            linkType: "markdown",
            to: "b.md",
            line: 3,
            text: "",
          },
        ],
        incoming: [],
      },
      "b.md": {
        title: "B",
        hash: "",
        indexed: "",
        tags: [],
        properties: {},
        outgoing: [],
        incoming: [],
        headings: [
          {
            level: 2,
            text: "Getting Started",
            slug: "getting-started",
            line: 0,
          },
          { level: 3, text: "Install", slug: "install", line: 2 },
        ],
      },
    },
  } as unknown as GraphSnapshot;

  it("labels #section links from the stored headings", () => {
    const result = getDocLinks(graph, { doc: "a.md" }, {}) as {
      outgoing: Array<{ target_heading: string | null }>;
    };
    expect(result.outgoing.map((o) => o.target_heading)).toEqual([
      "Getting Started",
      "Install",
      null,
    ]);
  });
});

describe("link health with stored headings and no bodies", () => {
  it("flags a missing #anchor and accepts an existing one", () => {
    const ws = "/ws";
    const stored = new Map([
      [
        "b.md",
        [
          {
            level: 2,
            text: "Getting Started",
            raw: "Getting Started",
            slug: "getting-started",
            legacySlug: "getting-started",
            line: 0,
          },
        ],
      ],
    ]);
    const health = computeLinkHealth(
      {
        getAllDocuments: () => [
          { path: "a.md", title: "A" },
          { path: "b.md", title: "B" },
        ],
        getAllMarkdownLinks: () => [
          {
            sourcePath: "a.md",
            rawTarget: "b.md#getting-started",
            lineNumber: 1,
            context: "",
          },
          {
            sourcePath: "a.md",
            rawTarget: "b.md#missing",
            lineNumber: 2,
            context: "",
          },
        ],
        getAllWikilinks: () => [],
        getDocumentBody: () => undefined,
        getStoredHeadings: (rel: string) => stored.get(rel),
      },
      ws,
      { fileExists: () => true, readFileContent: () => null },
    );
    expect(health.broken.map((b) => [b.target, b.reason])).toEqual([
      ["b.md#missing", "missing-heading"],
    ]);
  });
});
