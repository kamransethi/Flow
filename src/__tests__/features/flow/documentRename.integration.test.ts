/**
 * Integration tests for file rename / move tracking.
 *
 * Covers two complementary layers:
 *
 * Part A — Pure wikilink rewriting (rewriteWikilinksInContent)
 *   No filesystem, no VS Code APIs.  Tests every wikilink form and edge case.
 *
 * Part B — Full rename orchestration (handleDocumentRename)
 *   Uses a real GraphDatabase in a temp directory.
 *   VS Code APIs (findFiles, openTextDocument, applyEdit) are mocked so tests
 *   run without an extension host.  Verifies:
 *     - The workspace edit contains the correct rewritten content
 *     - The database removes the old path and indexes the new one
 *     - Backlinks resolve to the renamed document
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

import { rewriteWikilinksInContent } from "../../../core/graph/wikilinkRename";
import { GraphDatabase } from "../../../core/graph/database";
import { parseMarkdownFile } from "../../../core/graph/indexer";
import {
  handleDocumentRename,
  _setWikilinkDatabaseForTest,
  _deleteWikilinkDatabaseForTest,
} from "../../../features/flow/index";
import * as vscode from "vscode";

// ── Shared temp workspace ─────────────────────────────────────────────────────

const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "flow-rename-"));
const WS = path.join(TMP_ROOT, "workspace");

beforeAll(() => {
  fs.mkdirSync(WS, { recursive: true });
  fs.mkdirSync(path.join(WS, "docs"), { recursive: true });
  fs.mkdirSync(path.join(WS, "archive"), { recursive: true });
});

afterAll(() => {
  try {
    fs.rmSync(TMP_ROOT, { recursive: true, force: true });
  } catch {
    /* ignore cleanup errors */
  }
});

// ── Helpers ───────────────────────────────────────────────────────────────────

async function openDb(subdir?: string): Promise<GraphDatabase> {
  const dir = subdir
    ? (() => {
        fs.mkdirSync(path.join(TMP_ROOT, subdir), { recursive: true });
        return path.join(TMP_ROOT, subdir);
      })()
    : WS;
  const db = new GraphDatabase();
  await db.open(dir);
  return db;
}

function indexDoc(db: GraphDatabase, relPath: string, content: string): number {
  const parsed = parseMarkdownFile(content, relPath);
  const docId = db.upsertDocument(relPath, parsed.title, "testhash-" + relPath);
  db.clearLinksForDocument(docId);
  for (const link of parsed.links) {
    db.insertLink(docId, link.target, link.lineNumber, link.context);
  }
  return docId;
}

function makeUri(fsPath: string): {
  fsPath: string;
  path: string;
  scheme: string;
} {
  return { fsPath, path: fsPath.replace(/\\/g, "/"), scheme: "file" };
}

/**
 * Set up the VS Code mock so handleDocumentRename can run.
 * Returns a spy on applyEdit that captures the WorkspaceEdit passed to it.
 */
function setupVsCodeMocks(mdFilePaths: string[]): {
  capturedEdits: vscode.WorkspaceEdit[];
  applyEditSpy: jest.SpyInstance;
} {
  const capturedEdits: vscode.WorkspaceEdit[] = [];

  // findFiles returns the provided list of file URIs
  jest
    .spyOn(vscode.workspace, "findFiles")
    .mockResolvedValue(mdFilePaths.map(makeUri) as any);

  // openTextDocument reads the real file from disk and returns a minimal mock doc
  jest
    .spyOn(vscode.workspace, "openTextDocument")
    .mockImplementation(async (uri: any) => {
      const content = fs.readFileSync(uri.fsPath, "utf-8");
      return {
        getText: () => content,
        positionAt: (offset: number) => new vscode.Position(0, offset),
      } as any;
    });

  // applyEdit captures the edit so tests can inspect it
  const applyEditSpy = jest
    .spyOn(vscode.workspace, "applyEdit")
    .mockImplementation(async (edit: any) => {
      capturedEdits.push(edit);
      return true;
    });

  return { capturedEdits, applyEditSpy };
}

// ─────────────────────────────────────────────────────────────────────────────
// PART A: Pure wikilink rewriting — rewriteWikilinksInContent
// ─────────────────────────────────────────────────────────────────────────────

describe("rewriteWikilinksInContent — simple rename (root-level file)", () => {
  const OLD_ID = "old-note";
  const NEW_ID = "new-note";

  it("rewrites a plain basename wikilink", () => {
    expect(
      rewriteWikilinksInContent(
        "See [[old-note]] here.",
        OLD_ID,
        NEW_ID,
        OLD_ID,
        NEW_ID,
      ),
    ).toBe("See [[new-note]] here.");
  });

  it("preserves alias after pipe", () => {
    expect(
      rewriteWikilinksInContent(
        "See [[old-note|Display Text]] here.",
        OLD_ID,
        NEW_ID,
        OLD_ID,
        NEW_ID,
      ),
    ).toBe("See [[new-note|Display Text]] here.");
  });

  it("rewrites multiple wikilinks on the same line", () => {
    expect(
      rewriteWikilinksInContent(
        "[[old-note]] and [[old-note|Link]] are both here.",
        OLD_ID,
        NEW_ID,
        OLD_ID,
        NEW_ID,
      ),
    ).toBe("[[new-note]] and [[new-note|Link]] are both here.");
  });

  it("rewrites wikilinks across multiple lines", () => {
    const content = "Line one: [[old-note]]\nLine two: [[old-note|Alias]]\n";
    expect(
      rewriteWikilinksInContent(content, OLD_ID, NEW_ID, OLD_ID, NEW_ID),
    ).toBe("Line one: [[new-note]]\nLine two: [[new-note|Alias]]\n");
  });

  it("leaves unrelated wikilinks untouched", () => {
    const content = "See [[other-note]] and [[old-note]].";
    expect(
      rewriteWikilinksInContent(content, OLD_ID, NEW_ID, OLD_ID, NEW_ID),
    ).toBe("See [[other-note]] and [[new-note]].");
  });

  it("returns content unchanged when file has no reference to old identifier", () => {
    const content = "No wikilinks here at all.";
    const result = rewriteWikilinksInContent(
      content,
      OLD_ID,
      NEW_ID,
      OLD_ID,
      NEW_ID,
    );
    expect(result).toBe(content);
  });

  it("returns content unchanged when old and new identifiers are the same", () => {
    const content = "See [[old-note]] here.";
    const result = rewriteWikilinksInContent(
      content,
      OLD_ID,
      OLD_ID,
      OLD_ID,
      OLD_ID,
    );
    expect(result).toBe(content);
  });

  it("does not rewrite markdown links — those are handled separately", () => {
    const content = "See [link](./old-note.md) for details.";
    expect(
      rewriteWikilinksInContent(content, OLD_ID, NEW_ID, OLD_ID, NEW_ID),
    ).toBe(content);
  });
});

describe("rewriteWikilinksInContent — file in subdirectory (basename ≠ relIdentifier)", () => {
  const OLD_ID = "guide";
  const NEW_ID = "user-guide";
  const OLD_REL = "docs/guide";
  const NEW_REL = "docs/user-guide";

  it("rewrites a basename wikilink to new basename", () => {
    expect(
      rewriteWikilinksInContent(
        "See [[guide]] here.",
        OLD_ID,
        NEW_ID,
        OLD_REL,
        NEW_REL,
      ),
    ).toBe("See [[user-guide]] here.");
  });

  it("rewrites a full-path wikilink to new full path", () => {
    expect(
      rewriteWikilinksInContent(
        "See [[docs/guide]] here.",
        OLD_ID,
        NEW_ID,
        OLD_REL,
        NEW_REL,
      ),
    ).toBe("See [[docs/user-guide]] here.");
  });

  it("rewrites alias on a basename wikilink", () => {
    expect(
      rewriteWikilinksInContent(
        "See [[guide|The Guide]] here.",
        OLD_ID,
        NEW_ID,
        OLD_REL,
        NEW_REL,
      ),
    ).toBe("See [[user-guide|The Guide]] here.");
  });

  it("rewrites alias on a full-path wikilink", () => {
    expect(
      rewriteWikilinksInContent(
        "See [[docs/guide|The Guide]] here.",
        OLD_ID,
        NEW_ID,
        OLD_REL,
        NEW_REL,
      ),
    ).toBe("See [[docs/user-guide|The Guide]] here.");
  });

  it("rewrites both basename and full-path forms in the same file", () => {
    const content =
      "Short: [[guide]], long: [[docs/guide]], aliased: [[guide|G]].";
    expect(
      rewriteWikilinksInContent(content, OLD_ID, NEW_ID, OLD_REL, NEW_REL),
    ).toBe(
      "Short: [[user-guide]], long: [[docs/user-guide]], aliased: [[user-guide|G]].",
    );
  });

  it("leaves other subdirectory wikilinks untouched", () => {
    const content = "[[docs/guide]] vs [[archive/guide]].";
    expect(
      rewriteWikilinksInContent(content, OLD_ID, NEW_ID, OLD_REL, NEW_REL),
    ).toBe("[[docs/user-guide]] vs [[archive/guide]].");
  });
});

describe("rewriteWikilinksInContent — file move (same name, new directory)", () => {
  it("updates the full-path wikilink when file moves between directories", () => {
    // notes.md moves from docs/ → archive/
    expect(
      rewriteWikilinksInContent(
        "See [[docs/notes]] here.",
        "notes",
        "notes", // basename unchanged
        "docs/notes",
        "archive/notes",
      ),
    ).toBe("See [[archive/notes]] here.");
  });

  it("leaves basename wikilinks unchanged when only the path changes", () => {
    // basename form [[notes]] stays [[notes]] — path change only affects full-path form
    expect(
      rewriteWikilinksInContent(
        "See [[notes]] here.",
        "notes",
        "notes",
        "docs/notes",
        "archive/notes",
      ),
    ).toBe("See [[notes]] here.");
  });
});

describe("rewriteWikilinksInContent — special characters in identifier", () => {
  it("handles dots in identifier (regex-special) correctly", () => {
    // "my.note" contains '.' which is a regex wildcard — must be escaped
    expect(
      rewriteWikilinksInContent(
        "See [[my.note]] here.",
        "my.note",
        "my-note",
        "my.note",
        "my-note",
      ),
    ).toBe("See [[my-note]] here.");
  });

  it("does not match a superset identifier — [[my.notes]] is not [[my.note]]", () => {
    const content = "Ref [[my.notes]] and [[my.note]].";
    expect(
      rewriteWikilinksInContent(
        content,
        "my.note",
        "renamed",
        "my.note",
        "renamed",
      ),
    ).toBe("Ref [[my.notes]] and [[renamed]].");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// PART B: handleDocumentRename — full orchestration
// ─────────────────────────────────────────────────────────────────────────────

describe("handleDocumentRename — database state", () => {
  let db: GraphDatabase;
  let dbWs: string;

  beforeAll(async () => {
    dbWs = path.join(TMP_ROOT, "db-state-ws");
    fs.mkdirSync(dbWs, { recursive: true });
    db = await openDb("db-state-ws");
    _setWikilinkDatabaseForTest(dbWs, db);
  });

  afterAll(() => {
    _deleteWikilinkDatabaseForTest(dbWs);
    db?.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("removes the old path from the database after rename", async () => {
    const oldPath = path.join(dbWs, "old-doc.md");
    const newPath = path.join(dbWs, "new-doc.md");
    fs.writeFileSync(oldPath, "# Old Doc\n\nSome content.");
    fs.writeFileSync(newPath, "# Old Doc\n\nSome content.");

    indexDoc(db, "old-doc.md", "# Old Doc\n\nSome content.");
    expect(db.getDocumentByPath("old-doc.md")).not.toBeNull();

    setupVsCodeMocks([newPath]); // only the renamed file itself
    await handleDocumentRename(dbWs, oldPath, newPath, "old-doc", "new-doc");

    expect(db.getDocumentByPath("old-doc.md")).toBeNull();
  });

  it("indexes the new path in the database after rename", async () => {
    const oldPath = path.join(dbWs, "alpha.md");
    const newPath = path.join(dbWs, "beta.md");
    fs.writeFileSync(oldPath, "# Alpha\n\nContent.");
    fs.writeFileSync(newPath, "# Alpha\n\nContent.");

    indexDoc(db, "alpha.md", "# Alpha\n\nContent.");
    setupVsCodeMocks([newPath]);
    await handleDocumentRename(dbWs, oldPath, newPath, "alpha", "beta");

    expect(db.getDocumentByPath("beta.md")).not.toBeNull();
  });

  it("resolves backlinks from other files to the renamed document", async () => {
    const refPath = path.join(dbWs, "referencing.md");
    const oldPath = path.join(dbWs, "original.md");
    const newPath = path.join(dbWs, "renamed.md");
    const refContent = "Links to [[original]] here.";

    fs.writeFileSync(refPath, refContent);
    fs.writeFileSync(oldPath, "# Original\n");
    fs.writeFileSync(newPath, "# Original\n");

    indexDoc(db, "original.md", "# Original\n");
    indexDoc(db, "referencing.md", refContent);
    // Do NOT call resolveLinks here — handleDocumentRename calls it internally.
    // Pre-resolving would set resolvedPath = "original.md" (stale) which the
    // internal resolveLinks wouldn't overwrite (it only resolves null links).

    setupVsCodeMocks([refPath, newPath]);
    await handleDocumentRename(dbWs, oldPath, newPath, "original", "renamed");

    // After rename, backlinks to the renamed.md path should be present
    const backlinks = db.getBacklinks("renamed.md");
    expect(backlinks.some((b) => b.sourcePath === "referencing.md")).toBe(true);
  });
});

// Rewriting workspace files now lives in the single rename-guard plan
// (linkGuardian/renameEditPlan.ts); handleDocumentRename only updates the DB.
describe("handleDocumentRename — does not rewrite workspace files", () => {
  it("leaves files untouched and indexes only the new path", async () => {
    const ws = path.join(TMP_ROOT, "no-rewrite-ws");
    fs.mkdirSync(ws, { recursive: true });
    const db = await openDb("no-rewrite-ws");
    _setWikilinkDatabaseForTest(ws, db);
    const oldPath = path.join(ws, "old.md");
    const newPath = path.join(ws, "new.md");
    const refPath = path.join(ws, "ref.md");
    fs.writeFileSync(newPath, "# New\\n");
    fs.writeFileSync(refPath, "See [[old]] and [link](./old.md).");
    setupVsCodeMocks([refPath, newPath]);
    await handleDocumentRename(ws, oldPath, newPath, "old", "new");
    expect(fs.readFileSync(refPath, "utf8")).toBe(
      "See [[old]] and [link](./old.md).",
    );
    expect(db.getDocumentByPath("new.md")).not.toBeNull();
    expect(db.getDocumentByPath("old.md")).toBeNull();
    _deleteWikilinkDatabaseForTest(ws);
    db.close();
  });
});
