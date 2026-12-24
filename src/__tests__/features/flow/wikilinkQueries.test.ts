/**
 * Tests for simple query exports in features/flow/index.ts.
 * Uses _setWikilinkDatabaseForTest to inject a minimal mock database.
 */

import {
  getWikilinkDatabase,
  _setWikilinkDatabaseForTest,
  _deleteWikilinkDatabaseForTest,
  getWikilinkDocuments,
  getDocumentsByTag,
  resolveWikilinkPath,
  getWikilinkBacklinks,
  getProgressState,
  setErrorCallback,
  setProgressPushCallback,
  onWikilinkIndexChange,
  getIndexerCallbacks,
  getGraphCallbacks,
  deactivate,
} from "../../../features/flow/index";
import type { GraphDatabase } from "../../../core/graph/database";
import type { BacklinkEntry } from "../../../core/graph/engineTypes";

const WS = "/workspace";

function makeDb(
  docs: Array<{ id: number; path: string; title: string }> = [],
  headings: Array<{ label: string; level: number }> = [],
  tagDocs: Array<{ path: string; title: string }> = [],
  backlinks: BacklinkEntry[] = [],
): GraphDatabase {
  return {
    getAllDocuments: () => docs,
    getDocumentHeadings: () => headings,
    getDocsForTag: () => tagDocs,
    getBacklinks: () => backlinks,
  } as unknown as GraphDatabase;
}

afterEach(() => {
  _deleteWikilinkDatabaseForTest(WS);
});

describe("getWikilinkDatabase", () => {
  it("returns undefined when no database is set", () => {
    expect(getWikilinkDatabase(WS)).toBeUndefined();
  });

  it("returns the injected database", () => {
    const db = makeDb();
    _setWikilinkDatabaseForTest(WS, db);
    expect(getWikilinkDatabase(WS)).toBe(db);
  });
});

describe("getWikilinkDocuments", () => {
  it("returns empty array when no database registered", () => {
    expect(getWikilinkDocuments(WS)).toEqual([]);
  });

  it("returns documents from the injected database", () => {
    const db = makeDb([{ id: 1, path: "notes/hello.md", title: "Hello" }]);
    _setWikilinkDatabaseForTest(WS, db);

    const docs = getWikilinkDocuments(WS);
    expect(docs).toHaveLength(1);
    expect(docs[0].identifier).toBe("notes/hello");
    expect(docs[0].title).toBe("Hello");
    expect(docs[0].workspacePath).toBe(WS);
  });

  it("uses basename as title when title is empty", () => {
    const db = makeDb([{ id: 1, path: "notes/hello.md", title: "" }]);
    _setWikilinkDatabaseForTest(WS, db);

    const docs = getWikilinkDocuments(WS);
    expect(docs[0].title).toBe("hello");
  });

  it("returns all databases when workspacePath is omitted", () => {
    const ws2 = "/workspace2";
    const db1 = makeDb([{ id: 1, path: "a.md", title: "A" }]);
    const db2 = makeDb([{ id: 2, path: "b.md", title: "B" }]);
    _setWikilinkDatabaseForTest(WS, db1);
    _setWikilinkDatabaseForTest(ws2, db2);

    const docs = getWikilinkDocuments();
    expect(docs.length).toBeGreaterThanOrEqual(2);

    _deleteWikilinkDatabaseForTest(ws2);
  });
});

describe("getDocumentsByTag", () => {
  it("returns empty array when no database for workspace", () => {
    expect(getDocumentsByTag("todo", WS)).toEqual([]);
  });

  it("returns documents matching the tag", () => {
    const db = makeDb([], [], [{ path: "tasks.md", title: "Tasks" }]);
    _setWikilinkDatabaseForTest(WS, db);

    const results = getDocumentsByTag("todo", WS);
    expect(results).toHaveLength(1);
    expect(results[0].title).toBe("Tasks");
    expect(results[0].identifier).toBe("tasks");
  });
});

describe("resolveWikilinkPath", () => {
  it("returns undefined when no database registered", () => {
    expect(resolveWikilinkPath("note", WS)).toBeUndefined();
  });

  it("returns undefined for empty identifier", () => {
    const db = makeDb([{ id: 1, path: "note.md", title: "Note" }]);
    _setWikilinkDatabaseForTest(WS, db);
    expect(resolveWikilinkPath("", WS)).toBeUndefined();
  });

  it("resolves exact stem match", () => {
    const db = makeDb([{ id: 1, path: "notes/hello.md", title: "Hello" }]);
    _setWikilinkDatabaseForTest(WS, db);

    const result = resolveWikilinkPath("notes/hello", WS);
    expect(result).toContain("notes/hello.md");
  });

  it("strips .md extension before resolving", () => {
    const db = makeDb([{ id: 1, path: "hello.md", title: "Hello" }]);
    _setWikilinkDatabaseForTest(WS, db);

    expect(resolveWikilinkPath("hello.md", WS)).toContain("hello.md");
  });

  it("strips alias after pipe character", () => {
    const db = makeDb([{ id: 1, path: "hello.md", title: "Hello" }]);
    _setWikilinkDatabaseForTest(WS, db);

    expect(resolveWikilinkPath("hello|My Alias", WS)).toContain("hello.md");
  });

  it("strips anchor after # character", () => {
    const db = makeDb([{ id: 1, path: "hello.md", title: "Hello" }]);
    _setWikilinkDatabaseForTest(WS, db);

    expect(resolveWikilinkPath("hello#section", WS)).toContain("hello.md");
  });

  it("resolves by basename when stem does not match", () => {
    const db = makeDb([{ id: 1, path: "sub/folder/hello.md", title: "Hello" }]);
    _setWikilinkDatabaseForTest(WS, db);

    const result = resolveWikilinkPath("hello", WS);
    expect(result).toContain("hello.md");
  });

  it("is case-insensitive", () => {
    const db = makeDb([{ id: 1, path: "Hello.md", title: "Hello" }]);
    _setWikilinkDatabaseForTest(WS, db);

    expect(resolveWikilinkPath("HELLO", WS)).toContain("Hello.md");
  });
});

describe("resolveWikilinkPath — title-based match", () => {
  it("resolves a wikilink by document title when stem does not match", () => {
    // "q1-planning.md" has title "Q1 Planning Session"; wikilink is [[Q1 Planning Session]]
    const db = makeDb([
      { id: 1, path: "notes/q1-planning.md", title: "Q1 Planning Session" },
    ]);
    _setWikilinkDatabaseForTest(WS, db);

    const result = resolveWikilinkPath("Q1 Planning Session", WS);
    expect(result).toBeTruthy();
    expect(result).toContain("q1-planning.md");
  });

  it("opens the same-named note nearest the linking file", () => {
    // Regression: the first match in index order won, so clicking [[readme]]
    // in docs/guide.md could open api/readme.md.
    const db = makeDb([
      { id: 1, path: "api/readme.md", title: "API" },
      { id: 2, path: "docs/readme.md", title: "Docs" },
    ]);
    _setWikilinkDatabaseForTest(WS, db);
    expect(resolveWikilinkPath("readme", WS, `${WS}/docs/guide.md`)).toContain(
      "docs/readme.md",
    );
    expect(resolveWikilinkPath("readme", WS, `${WS}/api/other.md`)).toContain(
      "api/readme.md",
    );
  });

  it("prefers a filename over another note's title", () => {
    const db = makeDb([
      { id: 1, path: "other.md", title: "Plan" },
      { id: 2, path: "plan.md", title: "Roadmap" },
    ]);
    _setWikilinkDatabaseForTest(WS, db);
    expect(resolveWikilinkPath("plan", WS)).toContain("plan.md");
    expect(resolveWikilinkPath("plan", WS)).not.toContain("other.md");
  });

  it("does not fall through to title match when stem already matches", () => {
    const db = makeDb([
      { id: 1, path: "notes/hello.md", title: "Some Other Title" },
    ]);
    _setWikilinkDatabaseForTest(WS, db);

    // stem match should win; title "Some Other Title" should not interfere
    expect(resolveWikilinkPath("notes/hello", WS)).toContain("hello.md");
  });
});

describe("getWikilinkDocuments — .markdown extension", () => {
  it("produces correct identifier stem for .markdown extension files", () => {
    const db = makeDb([{ id: 1, path: "docs/guide.markdown", title: "Guide" }]);
    _setWikilinkDatabaseForTest(WS, db);

    const docs = getWikilinkDocuments(WS);
    const guide = docs.find((d) => d.fsPath.endsWith("guide.markdown"));
    expect(guide).toBeDefined();
    expect(guide!.identifier).toBe("docs/guide");
  });

  it("still strips .md extension for normal files", () => {
    const db = makeDb([{ id: 1, path: "notes/hello.md", title: "Hello" }]);
    _setWikilinkDatabaseForTest(WS, db);

    const docs = getWikilinkDocuments(WS);
    expect(docs[0].identifier).toBe("notes/hello");
  });
});

describe("getWikilinkBacklinks", () => {
  it("returns zero total and empty sources when no database", () => {
    const result = getWikilinkBacklinks("note.md", WS);
    expect(result).toEqual({ total: 0, sources: [] });
  });

  it("returns deduplicated backlinks up to the limit", () => {
    const bl: BacklinkEntry[] = [
      {
        sourcePath: "a.md",
        sourceTitle: "A",
        context: "",
        lineNumber: 1,
        rawTarget: "",
        linkType: "wikilink",
      },
      {
        sourcePath: "b.md",
        sourceTitle: "B",
        context: "",
        lineNumber: 1,
        rawTarget: "",
        linkType: "wikilink",
      },
      {
        sourcePath: "a.md",
        sourceTitle: "A",
        context: "",
        lineNumber: 5,
        rawTarget: "",
        linkType: "wikilink",
      },
    ];
    const db = makeDb([], [], [], bl);
    _setWikilinkDatabaseForTest(WS, db);

    const result = getWikilinkBacklinks("note.md", WS, 10);
    expect(result.total).toBe(2);
    expect(result.sources).toHaveLength(2);
  });

  it("respects the limit parameter", () => {
    const bl: BacklinkEntry[] = Array.from({ length: 5 }, (_, i) => ({
      sourcePath: `doc${i}.md`,
      sourceTitle: `Doc ${i}`,
      context: "",
      lineNumber: 1,
      rawTarget: "",
      linkType: "wikilink" as const,
    }));
    const db = makeDb([], [], [], bl);
    _setWikilinkDatabaseForTest(WS, db);

    const result = getWikilinkBacklinks("note.md", WS, 3);
    expect(result.total).toBe(5);
    expect(result.sources).toHaveLength(3);
  });
});

describe("getProgressState", () => {
  it("returns a snapshot with phase, indexTotal, and indexDone", () => {
    const state = getProgressState();
    expect(state).toHaveProperty("phase");
    expect(state).toHaveProperty("indexTotal");
    expect(state).toHaveProperty("indexDone");
  });
});

describe("setErrorCallback / setProgressPushCallback", () => {
  it("setErrorCallback does not throw", () => {
    expect(() => setErrorCallback(() => {})).not.toThrow();
  });

  it("setProgressPushCallback does not throw", () => {
    expect(() => setProgressPushCallback(() => {})).not.toThrow();
  });
});

describe("onWikilinkIndexChange", () => {
  it("calls event on the internal emitter", () => {
    // The vscode EventEmitter mock's .event is a jest.fn — just verify it doesn't throw
    expect(() => onWikilinkIndexChange(() => {})).not.toThrow();
  });
});

describe("getIndexerCallbacks", () => {
  it("returns null when database is not initialized", () => {
    expect(getIndexerCallbacks()).toBeNull();
  });
});

describe("getGraphCallbacks", () => {
  it("returns an object with getStats and rebuild", () => {
    const cbs = getGraphCallbacks();
    expect(cbs).toHaveProperty("getStats");
    expect(cbs).toHaveProperty("rebuild");
  });

  it("getStats returns an object with docCount and phase when database is null", () => {
    const cbs = getGraphCallbacks();
    const stats = cbs.getStats();
    expect(stats).toHaveProperty("docCount");
    expect(stats).toHaveProperty("phase");
    expect(stats).toHaveProperty("indexTotal");
    expect(stats).toHaveProperty("indexDone");
  });

  it("rebuild throws when database is not initialized", async () => {
    const cbs = getGraphCallbacks();
    await expect(cbs.rebuild()).rejects.toThrow("not initialized");
  });
});

describe("deactivate", () => {
  it("runs without error when nothing is initialized", () => {
    expect(() => deactivate()).not.toThrow();
  });
});
