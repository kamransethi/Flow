/**
 * FlowIndexService tests.
 *
 * Regression coverage for Bug #2 from the indexer code review: two
 * independent watcher mechanisms — the always-on wikilink indexer's raw
 * FileSystemWatcher and the Knowledge Graph feature's own FlowWatcher
 * instance — both fired on every .md change/create/delete against the same
 * shared GraphDatabase, racing each other and duplicating work. Also covers
 * Bug #2's rename-related symptom: vscode.workspace.onDidRenameFiles fires
 * in addition to, not instead of, the raw watcher's delete+create pair for
 * the same physical rename.
 *
 * FlowIndexService is now the single owner of watcher lifecycle and file
 * change dispatch for a workspace folder. These tests cover:
 *  - ensureWatching()'s idempotent/additive dedup (ensures the wikilink
 *    indexer and the KG feature never create two watchers for the same
 *    extension).
 *  - The rename guard that suppresses the raw watcher's shadow delete/create
 *    events for a coordinated rename.
 *  - Dispatch by extension (markdown vs. resource file) and includeProperties
 *    / "graph:reindexed" source-label parity with the two mechanisms this
 *    service replaces (wikilink-only vs. Knowledge-Graph-active).
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";
import { GraphDatabase } from "../../../core/graph/database";
import { FlowIndexService } from "../../../features/flow/flowIndexService";
import { WIKILINK_GRAPH_RESOURCE_EXTENSIONS } from "../../../core/graph/graphFileTypes";
import {
  _setWikilinkDatabaseForTest,
  _deleteWikilinkDatabaseForTest,
} from "../../../features/flow/flowWikilinkQueries";
import { _state } from "../../../features/flow/flowState";
import { eventBus } from "../../../core/eventBus";

const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "flow-index-service-"));

afterAll(() => {
  try {
    fs.rmSync(TMP_ROOT, { recursive: true, force: true });
  } catch {
    /* ignore cleanup errors */
  }
});

function makeUri(fsPath: string): vscode.Uri {
  return { fsPath, path: fsPath, scheme: "file" } as unknown as vscode.Uri;
}

describe("FlowIndexService", () => {
  let ws: string;
  let db: GraphDatabase;
  let service: FlowIndexService;

  beforeEach(async () => {
    ws = fs.mkdtempSync(path.join(TMP_ROOT, "ws-"));
    db = new GraphDatabase();
    await db.open(ws);
    _setWikilinkDatabaseForTest(ws, db);
    service = new FlowIndexService({
      correlationWindowMs: 20,
      changeDebounceMs: 5,
    });
  });

  afterEach(() => {
    service.dispose();
    _deleteWikilinkDatabaseForTest(ws);
    db.close();
    _state.database = null;
    _state.currentWorkspacePath = null;
    jest.restoreAllMocks();
  });

  describe("ensureWatching", () => {
    it("creates exactly one watcher per default extension on first call", () => {
      const spy = jest.spyOn(vscode.workspace, "createFileSystemWatcher");
      service.ensureWatching(ws);
      // .md + every linkable attachment/image extension, plus the one
      // linked-file watcher (see "linked-file watcher" below).
      const expected =
        1 + new Set([...WIKILINK_GRAPH_RESOURCE_EXTENSIONS]).size + 1;
      expect(spy).toHaveBeenCalledTimes(expected);
    });

    it("does not create duplicate watchers on a second call for the same folder", () => {
      const spy = jest.spyOn(vscode.workspace, "createFileSystemWatcher");
      service.ensureWatching(ws);
      spy.mockClear();
      // Simulates the KG feature calling ensureWatching() for a folder the
      // always-on wikilink indexer already watches — must be a no-op.
      service.ensureWatching(ws);
      expect(spy).not.toHaveBeenCalled();
    });

    it("only creates watchers for genuinely new extensions on a later call", () => {
      const spy = jest.spyOn(vscode.workspace, "createFileSystemWatcher");
      service.ensureWatching(ws); // covers .md + every linkable resource extension
      spy.mockClear();
      service.ensureWatching(ws, [".bpmn", ".csv"]); // .csv already covered, .bpmn is new
      expect(spy).toHaveBeenCalledTimes(1);
    });

    it("stopWatching disposes all watcher instances for the folder", () => {
      service.ensureWatching(ws);
      service.ensureWatching(ws, [".bpmn"]);
      const createSpy = jest.spyOn(vscode.workspace, "createFileSystemWatcher");
      // Verify stopWatching is safe to call and watchers can be re-added after.
      createSpy.mockClear();
      service.stopWatching(ws);
      service.ensureWatching(ws);
      // After stopWatching, covered set is cleared, so every default extension
      // (and the linked-file watcher) is watched again.
      expect(createSpy).toHaveBeenCalledTimes(
        1 + new Set([...WIKILINK_GRAPH_RESOURCE_EXTENSIONS]).size + 1,
      );
    });
  });

  describe("linked-file watcher", () => {
    it("watches every file for create/delete only, once per folder", () => {
      const spy = jest.spyOn(vscode.workspace, "createFileSystemWatcher");
      service.ensureWatching(ws);
      service.ensureWatching(ws, [".bpmn"]);
      const linked = spy.mock.calls.filter(
        ([pattern]) => (pattern as { pattern?: string }).pattern === "**/*",
      );
      expect(linked).toHaveLength(1);
      // (pattern, ignoreCreate, ignoreChange, ignoreDelete)
      expect(linked[0].slice(1)).toEqual([false, true, false]);
    });

    it("refreshes link health when a linked file is created or deleted", async () => {
      // Regression: only .md and indexed resource files were watched, so
      // deleting an image left its links "fine" until the next full index.
      const src = db.upsertDocument("notes/a.md", "A", "h");
      db.insertLink(
        src,
        "img/logo.png",
        1,
        "![](../img/logo.png)",
        "../img/logo.png",
        "markdown",
      );
      const save = jest.spyOn(db, "scheduleSave");
      await service.handleLinkedFilesChanged(ws, ["img/logo.png"]);
      expect(save).toHaveBeenCalledTimes(1);
    });

    it("ignores files no link points at", async () => {
      const save = jest.spyOn(db, "scheduleSave");
      await service.handleLinkedFilesChanged(ws, ["build/out.js"]);
      expect(save).not.toHaveBeenCalled();
    });
  });

  describe("handleFileChanged batching", () => {
    it("coalesces a burst into one resolveLinks and one notification", async () => {
      const resolve = jest.spyOn(db, "resolveLinks");
      const save = jest.spyOn(db, "scheduleSave");
      const emit = jest.spyOn(eventBus, "emit");
      const files = Array.from({ length: 5 }, (_, i) => {
        const f = path.join(ws, `n${i}.md`);
        fs.writeFileSync(f, `# N${i}\n`);
        return f;
      });
      await Promise.all(
        files.map((f) => service.handleFileChanged(ws, makeUri(f))),
      );
      expect(resolve).toHaveBeenCalledTimes(1);
      expect(save).toHaveBeenCalledTimes(1);
      expect(
        emit.mock.calls.filter(([e]) => e.type === "graph:reindexed"),
      ).toHaveLength(1);
    });
  });

  describe("handleFileChanged", () => {
    it("indexes a markdown file without frontmatter properties when the KG feature isn't active for this workspace", async () => {
      const filePath = path.join(ws, "note.md");
      fs.writeFileSync(filePath, "---\nstatus: draft\n---\n# Note\nbody\n");

      await service.handleFileChanged(ws, makeUri(filePath));

      const doc = db.getAllDocuments().find((d) => d.path === "note.md");
      expect(doc).toBeDefined();
      expect(db.getPropertiesForDocument("note.md")).toEqual([]);
    });

    it("indexes a markdown file WITH frontmatter properties when the KG feature owns this workspace's database", async () => {
      const filePath = path.join(ws, "note.md");
      fs.writeFileSync(filePath, "---\nstatus: draft\n---\n# Note\nbody\n");
      // Simulate the KG feature being active for this workspace, sharing db.
      _state.currentWorkspacePath = ws;
      _state.database = db;

      await service.handleFileChanged(ws, makeUri(filePath));

      expect(db.getPropertiesForDocument("note.md")).toEqual(
        expect.arrayContaining([{ key: "status", value: "draft" }]),
      );
    });

    it("indexes a resource file (.csv) as a title-only document, not full markdown parsing", async () => {
      const filePath = path.join(ws, "data.csv");
      fs.writeFileSync(filePath, "a,b,c\n1,2,3\n");

      await service.handleFileChanged(ws, makeUri(filePath));

      const doc = db.getAllDocuments().find((d) => d.path === "data.csv");
      expect(doc).toBeDefined();
    });

    it("is a no-op when the relative path is currently guarded by an in-flight rename", async () => {
      const filePath = path.join(ws, "note.md");
      fs.writeFileSync(filePath, "# Note\n");

      // Manually mark the path as guarded (simulates handleRename having
      // just processed this exact path).
      (service as unknown as { guard: (w: string, r: string) => void }).guard(
        ws,
        "note.md",
      );

      await service.handleFileChanged(ws, makeUri(filePath));

      expect(
        db.getAllDocuments().find((d) => d.path === "note.md"),
      ).toBeUndefined();
    });
  });

  describe("handleFileDeleted", () => {
    it("removes the document from the database", async () => {
      const filePath = path.join(ws, "note.md");
      fs.writeFileSync(filePath, "# Note\n");
      await service.handleFileChanged(ws, makeUri(filePath));
      expect(
        db.getAllDocuments().find((d) => d.path === "note.md"),
      ).toBeDefined();

      await service.handleFileDeleted(ws, makeUri(filePath));

      expect(
        db.getAllDocuments().find((d) => d.path === "note.md"),
      ).toBeUndefined();
    });

    it("is a no-op when the relative path is currently guarded by an in-flight rename", async () => {
      const filePath = path.join(ws, "note.md");
      fs.writeFileSync(filePath, "# Note\n");
      await service.handleFileChanged(ws, makeUri(filePath));

      (service as unknown as { guard: (w: string, r: string) => void }).guard(
        ws,
        "note.md",
      );

      await service.handleFileDeleted(ws, makeUri(filePath));

      // Guarded delete must be swallowed — document must still exist.
      expect(
        db.getAllDocuments().find((d) => d.path === "note.md"),
      ).toBeDefined();
    });
  });

  describe("handleRename — guards against the watcher's shadow delete+create events", () => {
    it("guards both the old and new relative paths for the duration of the rename", async () => {
      const oldPath = path.join(ws, "old.md");
      const newPath = path.join(ws, "new.md");
      fs.writeFileSync(oldPath, "# Old\n");

      // handleDocumentRename (delegated to internally) reads real files via
      // vscode.workspace.findFiles/openTextDocument to rewrite links across
      // the workspace — mock those to a no-op workspace scan.
      jest.spyOn(vscode.workspace, "findFiles").mockResolvedValue([]);
      fs.renameSync(oldPath, newPath);

      const renamePromise = service.handleRename(
        ws,
        oldPath,
        newPath,
        "old",
        "new",
      );

      // While the rename is still in flight (before its `finally` clears the
      // guard), both paths must be guarded so the raw watcher's shadow
      // events for this exact rename are ignored.
      expect(service.isGuarded(ws, "old.md")).toBe(true);
      expect(service.isGuarded(ws, "new.md")).toBe(true);

      await renamePromise;
    });

    it("swallows the watcher's shadow delete(old)+create(new) events instead of re-processing them", async () => {
      const oldPath = path.join(ws, "old.md");
      const newPath = path.join(ws, "new.md");
      fs.writeFileSync(oldPath, "# Old\n");
      await service.handleFileChanged(ws, makeUri(oldPath));
      expect(
        db.getAllDocuments().find((d) => d.path === "old.md"),
      ).toBeDefined();

      jest.spyOn(vscode.workspace, "findFiles").mockResolvedValue([]);
      fs.renameSync(oldPath, newPath);

      await service.handleRename(ws, oldPath, newPath, "old", "new");

      // Simulate the raw FileSystemWatcher's independent shadow events for
      // the same physical rename, arriving right after handleRename ran.
      await service.handleFileDeleted(ws, makeUri(oldPath));
      await service.handleFileChanged(ws, makeUri(newPath));

      // The rename already deleted "old.md" and indexed "new.md" — the
      // shadow events must not undo or duplicate that work.
      expect(
        db.getAllDocuments().find((d) => d.path === "old.md"),
      ).toBeUndefined();
      expect(
        db.getAllDocuments().find((d) => d.path === "new.md"),
      ).toBeDefined();
    });

    it("is a no-op when no wikilink database is open for the workspace", async () => {
      _deleteWikilinkDatabaseForTest(ws);
      jest.spyOn(vscode.workspace, "findFiles").mockResolvedValue([]);

      await expect(
        service.handleRename(
          ws,
          path.join(ws, "old.md"),
          path.join(ws, "new.md"),
          "old",
          "new",
        ),
      ).resolves.toBeUndefined();

      _setWikilinkDatabaseForTest(ws, db);
    });
  });

  describe("emitIndexChanged source label", () => {
    it("emits a 'wikilink' reindex event when the KG feature is not active", async () => {
      const filePath = path.join(ws, "note.md");
      fs.writeFileSync(filePath, "# Note\n");
      const received: string[] = [];
      const unsub = eventBus.on("graph:reindexed", (e) => {
        received.push(e.source);
      });

      await service.handleFileChanged(ws, makeUri(filePath));

      unsub();
      expect(received).toContain("wikilink");
    });

    it("emits a 'kg-incremental' reindex event when the KG feature owns this workspace's database", async () => {
      const filePath = path.join(ws, "note.md");
      fs.writeFileSync(filePath, "# Note\n");
      _state.currentWorkspacePath = ws;
      _state.database = db;
      const received: string[] = [];
      const unsub = eventBus.on("graph:reindexed", (e) => {
        received.push(e.source);
      });

      await service.handleFileChanged(ws, makeUri(filePath));

      unsub();
      expect(received).toContain("kg-incremental");
    });
  });
});
