/** @jest-environment node */
/** Spec 231 slice 1: typed frontmatter properties, schema backfill, provenance. */
import { afterEach, describe, expect, it } from "@jest/globals";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  parseMarkdownFile,
  indexDocumentContent,
} from "../../../core/graph/indexer";
import { GraphDatabase } from "../../../core/graph/database";
import {
  getLinksByPropertyKey,
  getTypedPropertiesForDocument,
} from "../../../core/graph/sheetStore";
import {
  createSchema,
  ensureSqlJsLoaded,
  getAll,
} from "../../../core/graph/sqlEngine";
import { resolveGraphJsonPath } from "../../../core/graph/storagePaths";
import {
  filterDocPathsByProperty,
  getPropertyKeySources,
  listDocs,
  sortDocPathsByProperty,
  type GraphSnapshot,
} from "../../../core/graph";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    fs.rmSync(root, { recursive: true, force: true });
});

function tmpWorkspace(): string {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "flow-sheet-engine-"));
  roots.push(ws);
  return ws;
}

function graphFromDb(
  db: GraphDatabase,
  ws: string,
  storageRoot?: string,
): GraphSnapshot {
  db.flushAsync();
  db.saveNow();
  return JSON.parse(
    fs.readFileSync(resolveGraphJsonPath(ws, storageRoot), "utf8"),
  ) as GraphSnapshot;
}

describe("spec 231 typed properties", () => {
  const content = `---
title: Sample
priority: 3
done: true
due: 2026-12-31
reviewers: [Alice, Bob]
meta: {area: eng, level: 2}
empty:
---
# Sample
`;

  it("AC-001 stores raw text, typed kind/value and the compatibility string map", () => {
    const doc = parseMarkdownFile(content, "notes/sample.md");
    const byKey = Object.fromEntries(doc.properties.map((p) => [p.key, p]));
    expect(byKey.priority).toMatchObject({
      raw: "3",
      kind: "number",
      typedValue: 3,
      value: "3",
    });
    expect(byKey.done).toMatchObject({
      raw: "true",
      kind: "boolean",
      typedValue: true,
      value: "true",
    });
    expect(byKey.due).toMatchObject({
      raw: "2026-12-31",
      kind: "date",
      typedValue: "2026-12-31",
      value: "2026-12-31",
    });
    expect(byKey.reviewers).toMatchObject({
      raw: "[Alice, Bob]",
      kind: "array",
      typedValue: ["Alice", "Bob"],
      value: "Alice,Bob",
    });
    expect(byKey.meta).toMatchObject({
      raw: "{area: eng, level: 2}",
      kind: "object",
      typedValue: { area: "eng", level: 2 },
      value: "[object Object]",
    });
    expect(byKey.empty).toMatchObject({
      raw: "",
      kind: "null",
      typedValue: null,
      value: "",
    });
    const compat = Object.fromEntries(
      doc.properties.map((p) => [p.key, p.value]),
    );
    expect(compat.priority).toBe("3");
    expect(compat.reviewers).toBe("Alice,Bob");
    expect(compat.meta).toBe("[object Object]");
  });

  it("AC-002 records an unparseable marker for malformed YAML frontmatter", () => {
    const doc = parseMarkdownFile(
      "---\nstatus: [unclosed\n---\n# Broken\n",
      "broken.md",
    );
    expect(doc.frontmatterParse).toBe("unparseable");
    expect(doc.properties).toEqual([]);
  });

  it("AC-002 bumps schema, backfills typed properties and marks legacy graphs explicitly", async () => {
    const ws = tmpWorkspace();
    const storageRoot = path.join(ws, "store");
    fs.mkdirSync(storageRoot, { recursive: true });
    const legacy: GraphSnapshot = {
      meta: {
        version: 11,
        generator: "Flow",
        workspace: ws,
        generated: "2026-01-01T00:00:00Z",
        documentCount: 1,
        linkCount: 0,
        brokenLinkCount: 0,
        tagCount: 0,
        orphanCount: 1,
      },
      documents: {
        "old.md": {
          title: "Old",
          hash: "oldhash",
          indexed: "2026-01-01T00:00:00Z",
          tags: [],
          properties: { priority: "3" },
          outgoing: [],
          incoming: [],
        },
      },
      tagIndex: {},
      orphans: ["old.md"],
      brokenLinks: [],
    };
    const legacyPath = resolveGraphJsonPath(ws, storageRoot);
    fs.mkdirSync(path.dirname(legacyPath), { recursive: true });
    fs.writeFileSync(legacyPath, JSON.stringify(legacy));
    const db = new GraphDatabase({ storageRoot });
    await db.open(ws);
    expect(db.getDocumentHash("old.md")).toBe("");
    expect(getTypedPropertiesForDocument(db, "old.md").priority).toMatchObject({
      raw: "3",
      kind: "legacy",
      value: "3",
    });
    const before = graphFromDb(db, ws, storageRoot);
    expect(before.documents["old.md"].legacyProperties).toBe(true);
    expect(before.documents["old.md"].properties).toEqual({ priority: "3" });

    // Reparse from disk (the bumped schema resets the hash/indexed path).
    indexDocumentContent(
      db,
      "old.md",
      "---\npriority: 3\ntitle: Old\n---\n",
      "newhash",
      true,
    );
    const after = graphFromDb(db, ws, storageRoot);
    expect(after.documents["old.md"].legacyProperties).toBeUndefined();
    expect(after.documents["old.md"].typedProperties?.priority).toMatchObject({
      raw: "3",
      kind: "number",
      value: 3,
    });
    expect(after.documents["old.md"].properties.priority).toBe("3");
    db.close();
  });

  it("AC-002 persists the unparseable marker through storage", async () => {
    const ws = tmpWorkspace();
    const storageRoot = path.join(ws, "store");
    fs.mkdirSync(storageRoot, { recursive: true });
    const db = new GraphDatabase({ storageRoot });
    await db.open(ws);
    indexDocumentContent(
      db,
      "broken.md",
      "---\nstatus: [unclosed\n---\n",
      "h",
      true,
    );
    const snap = graphFromDb(db, ws, storageRoot);
    expect(snap.documents["broken.md"].frontmatterParse).toBe("unparseable");
    db.close();
  });

  it("AC-003 sorts and filters by real type with deterministic array/object order", () => {
    const doc = (
      props: Record<string, string>,
      typed: Record<
        string,
        {
          raw: string;
          kind: "number" | "date" | "boolean" | "string" | "array" | "object";
          value: unknown;
        }
      >,
    ) => ({
      title: "T",
      hash: "h",
      indexed: "2026-01-01T00:00:00Z",
      tags: [],
      properties: props,
      typedProperties: typed as never,
      outgoing: [],
      incoming: [],
    });
    const graph: GraphSnapshot = {
      meta: {
        version: 12,
        generator: "Flow",
        workspace: "/ws",
        generated: "",
        documentCount: 4,
        linkCount: 0,
        brokenLinkCount: 0,
        tagCount: 0,
        orphanCount: 4,
      },
      documents: {
        "a.md": doc(
          { priority: "10" },
          { priority: { raw: "10", kind: "number", value: 10 } },
        ),
        "b.md": doc(
          { priority: "2" },
          { priority: { raw: "2", kind: "number", value: 2 } },
        ),
        "c.md": doc(
          { priority: "1" },
          { priority: { raw: "1", kind: "number", value: 1 } },
        ),
        "d.md": doc(
          { due: "2026-01-02", done: "false", tags: "x" },
          {
            due: { raw: "2026-01-02", kind: "date", value: "2026-01-02" },
            done: { raw: "false", kind: "boolean", value: false },
            tags: { raw: "[b, a]", kind: "array", value: ["b", "a"] },
          },
        ),
        "e.md": doc(
          { due: "2025-12-31", done: "true", tags: "y" },
          {
            due: { raw: "2025-12-31", kind: "date", value: "2025-12-31" },
            done: { raw: "true", kind: "boolean", value: true },
            tags: { raw: "[a, b]", kind: "array", value: ["a", "b"] },
          },
        ),
      },
      tagIndex: {},
      orphans: [],
      brokenLinks: [],
    };
    expect(sortDocPathsByProperty(graph, "priority").slice(0, 3)).toEqual([
      "c.md",
      "b.md",
      "a.md",
    ]);
    expect(sortDocPathsByProperty(graph, "due")).toEqual([
      "e.md",
      "d.md",
      "a.md",
      "b.md",
      "c.md",
    ]);
    expect(sortDocPathsByProperty(graph, "due", "desc")[0]).toBe("d.md");
    expect(filterDocPathsByProperty(graph, "priority", 1)).toEqual(["c.md"]);
    expect(filterDocPathsByProperty(graph, "priority", "1")).toEqual(["c.md"]);
    expect(filterDocPathsByProperty(graph, "done", true)).toEqual(["e.md"]);
    expect(filterDocPathsByProperty(graph, "tags", ["a", "b"])).toEqual([
      "e.md",
    ]);
    const listed = listDocs(graph, { property: "priority", value: 1 }) as {
      total: number;
      results: Array<{ path: string }>;
    };
    expect(listed.total).toBe(1);
    expect(listed.results[0].path).toBe("c.md");
    const sorted = listDocs(graph, { sort: "priority" }) as {
      results: Array<{ path: string }>;
    };
    expect(sorted.results.slice(0, 3).map((r) => r.path)).toEqual([
      "c.md",
      "b.md",
      "a.md",
    ]);
  });

  it("AC-004 tags wikilinks in frontmatter properties and keeps body links empty", async () => {
    const md = `---
owner: "[[Alice]]"
assignee: "[[Bob]]"
decision_owner: "[[Carol]]"
reviewers:
  - "[[Alice]]"
  - Bob
watchers: ["[[Dana]]"]
blocked_by: ["[[Note A]]", "[[Note B]]"]
---
# Task

See [[Body Note]].
`;
    const parsed = parseMarkdownFile(md, "task.md");
    const keyed = parsed.links.map((l) => [l.target, l.propertyKey ?? ""]);
    expect(keyed).toEqual(
      expect.arrayContaining([
        ["alice", "owner"],
        ["bob", "assignee"],
        ["carol", "decision_owner"],
        ["alice", "reviewers"],
        ["dana", "watchers"],
        ["note a", "blocked_by"],
        ["note b", "blocked_by"],
      ]),
    );
    const body = parsed.links.find((l) => l.target.includes("body"));
    expect(body?.propertyKey).toBeUndefined();

    const ws = tmpWorkspace();
    const storageRoot = path.join(ws, "store");
    fs.mkdirSync(storageRoot, { recursive: true });
    const db = new GraphDatabase({ storageRoot });
    await db.open(ws);
    indexDocumentContent(db, "task.md", md, "h", true);
    indexDocumentContent(db, "note a.md", "# Note A\n", "h2", true);
    db.resolveLinks();
    expect(getLinksByPropertyKey(db, "owner").map((l) => l.sourcePath)).toEqual(
      ["task.md"],
    );
    expect(
      getLinksByPropertyKey(db, "blocked_by", "note a.md").map(
        (l) => l.sourcePath,
      ),
    ).toEqual(["task.md"]);
    expect(
      getLinksByPropertyKey(db, "blocked_by").length,
    ).toBeGreaterThanOrEqual(2);
    const snap = graphFromDb(db, ws, storageRoot);
    expect(getPropertyKeySources(snap, "owner")).toEqual([
      { sourcePath: "task.md", target: "alice", to: null, line: 2 },
    ]);
    expect(
      snap.documents["task.md"].outgoing.find((l) => l.target === "body note")
        ?.propertyKey,
    ).toBeUndefined();

    await ensureSqlJsLoaded();
    const sqlDb = createSchema();
    const indexes = getAll<{ name: string }>(
      sqlDb,
      "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_links_property_key'",
    );
    expect(indexes).toHaveLength(1);
    db.close();
  });

  it("AC-005 round-trips typed properties and propertyKey through SQL and graph JSON", async () => {
    const ws = tmpWorkspace();
    const storageRoot = path.join(ws, "store");
    fs.mkdirSync(storageRoot, { recursive: true });
    const db = new GraphDatabase({ storageRoot });
    await db.open(ws);
    const md = '---\npriority: 3\nowner: "[[Alice]]"\n---\n[[Body]]\n';
    indexDocumentContent(db, "notes/task.md", md, "h", true);
    indexDocumentContent(db, "alice.md", "# Alice\n", "h2", true);
    db.resolveLinks();
    const snap = graphFromDb(db, ws, storageRoot);
    expect(snap.documents["notes/task.md"].typedProperties?.priority).toEqual({
      raw: "3",
      kind: "number",
      value: 3,
    });
    expect(
      snap.documents["notes/task.md"].outgoing.find((l) => l.target === "alice")
        ?.propertyKey,
    ).toBe("owner");
    // Old string property map still reads.
    expect(snap.documents["notes/task.md"].properties.priority).toBe("3");
    db.close();

    const re = new GraphDatabase({ storageRoot });
    await re.open(ws);
    expect(getTypedPropertiesForDocument(re, "notes/task.md").priority).toEqual(
      {
        raw: "3",
        kind: "number",
        value: 3,
      },
    );
    expect(getLinksByPropertyKey(re, "owner").length).toBe(1);
    re.close();
  });
});
