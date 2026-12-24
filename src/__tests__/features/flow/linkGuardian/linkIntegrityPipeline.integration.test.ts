/**
 * Integration tests for the Link Integrity Pipeline (spec 202 Phase 2:
 * T003â€“T006, FR-001â€“FR-003, AC-002/AC-003).
 *
 * Real temp workspace + real GraphDatabase; VS Code APIs go through the
 * automatic jest mock (`src/__mocks__/vscode.ts`). External moves are driven
 * as raw watcher events (`fs.renameSync` + delete/create) so no Editor event
 * source is involved.
 */

import * as crypto from "crypto";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";
import { GraphDatabase } from "../../../../core/graph/database";
import { indexDocumentContent } from "../../../../core/graph/indexer";
import { FlowIndexService } from "../../../../features/flow/flowIndexService";
import {
  _setWikilinkDatabaseForTest,
  _deleteWikilinkDatabaseForTest,
} from "../../../../features/flow/flowWikilinkQueries";
import { registerRenameGuard } from "../../../../features/flow/linkGuardian/renameGuard";
import * as extensionConfig from "../../../../config/extensionConfig";
import {
  getFlowStatus,
  onFlowStatusChange,
  resetFlowStatusForTests,
} from "../../../../services/flowStatusState";
import { DocumentSync } from "../../../../editor/handlers/documentSyncHandler";
import {
  registerFlowDocumentHost,
  clearFlowDocumentHostsForTests,
} from "../../../../editor/flowDocumentHosts";
import { getFlowOutputChannel } from "../../../../features/flow/statusBar";
import {
  getSuccessFlash,
  resetSuccessFlashForTests,
} from "../../../../core/successFlash";

const lines: string[] = [];
let ws: string;
let db: GraphDatabase;
let service: FlowIndexService | undefined;

function makeUri(fsPath: string): vscode.Uri {
  return vscode.Uri.file(fsPath);
}

function sha256(content: string): string {
  return crypto.createHash("sha256").update(content).digest("hex");
}

function seedMarkdown(relPath: string, content: string): void {
  const abs = path.join(ws, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, "utf8");
  indexDocumentContent(db, relPath, content, sha256(content), false);
}

function seedLinkedPair(): void {
  seedMarkdown("docs/target.md", "# Target\n\nBody\n");
  seedMarkdown(
    "index.md",
    "See [target](docs/target.md) and [[docs/target]] here.\n",
  );
  db.resolveLinks();
}

function moveTargetOnDisk(): { oldAbs: string; newAbs: string } {
  const oldAbs = path.join(ws, "docs", "target.md");
  const newAbs = path.join(ws, "archive", "target.md");
  fs.mkdirSync(path.dirname(newAbs), { recursive: true });
  fs.renameSync(oldAbs, newAbs);
  return { oldAbs, newAbs };
}

function makeMockDoc(
  fsPath: string,
  content: string,
  dirty: boolean,
): vscode.TextDocument {
  return {
    uri: {
      fsPath,
      path: fsPath.replace(/\\/g, "/"),
      scheme: "file",
      toString: () => `file://${fsPath.replace(/\\/g, "/")}`,
    },
    fileName: fsPath,
    isDirty: dirty,
    getText: () => content,
    positionAt: (offset: number) => ({ line: 0, character: offset }),
    save: jest.fn(async () => true),
  } as unknown as vscode.TextDocument;
}

beforeEach(async () => {
  ws = fs.mkdtempSync(path.join(os.tmpdir(), "flow-integrity-"));
  db = new GraphDatabase();
  await db.open(ws);
  _setWikilinkDatabaseForTest(ws, db);
  (vscode.workspace as unknown as { textDocuments: unknown[] }).textDocuments =
    [];
  lines.length = 0;
  jest
    .spyOn(getFlowOutputChannel(), "appendLine")
    .mockImplementation((line: string) => {
      lines.push(line);
    });
});

afterEach(() => {
  service?.dispose();
  service = undefined;
  _deleteWikilinkDatabaseForTest(ws);
  db.close();
  resetSuccessFlashForTests();
  resetFlowStatusForTests();
  clearFlowDocumentHostsForTests();
  (vscode.workspace as unknown as { textDocuments: unknown[] }).textDocuments =
    [];
  jest.restoreAllMocks();
  fs.rmSync(ws, { recursive: true, force: true });
});

describe("Link Integrity Pipeline â€” external watcher move (AC-002)", () => {
  it("pairs delete+create by hash, repairs backlinks on disk, logs and resolves the graph", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedLinkedPair();
    const { oldAbs, newAbs } = moveTargetOnDisk();

    const deleteDone = service.handleFileDeleted(ws, makeUri(oldAbs));
    const createDone = service.handleFileChanged(ws, makeUri(newAbs));
    await Promise.all([deleteDone, createDone]);

    const fixed = fs.readFileSync(path.join(ws, "index.md"), "utf8");
    expect(fixed).toContain("archive/target.md");
    expect(fixed).toContain("[[archive/target]]");
    expect(fixed).not.toContain("docs/target.md");
    expect(fixed).not.toContain("[[docs/target]]");

    const moveLine = lines.find(
      (line) =>
        line.includes("Move:") &&
        line.includes("docs/target.md") &&
        line.includes("archive/target.md"),
    );
    expect(moveLine).toBeDefined();
    expect(lines.some((line) => line.includes("index.md:1"))).toBe(true);
    expect(lines.some((line) => /Fixed .* link/.test(line))).toBe(true);
    expect(getSuccessFlash()?.message).toMatch(/Fixed .* link/);

    expect(db.getDocumentByPath("docs/target.md")).toBeNull();
    expect(db.getDocumentByPath("archive/target.md")).not.toBeNull();
    expect(
      db
        .getBacklinks("archive/target.md")
        .some((b) => b.sourcePath === "index.md"),
    ).toBe(true);
  });

  it("publishes pipeline phases to the shared Flow status bar and logs each phase (AC-007)", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedLinkedPair();
    const { oldAbs, newAbs } = moveTargetOnDisk();
    const phases: string[] = [];
    const subscription = onFlowStatusChange((slice) => {
      if (slice !== "graph") return;
      const pipeline = getFlowStatus().graph.pipeline;
      if (pipeline) {
        phases.push(`${pipeline.phase}:${pipeline.done}/${pipeline.total}`);
      }
    });

    await service.submitMoves([
      {
        workspacePath: ws,
        oldFsPath: oldAbs,
        newFsPath: newAbs,
        source: "explorer",
      },
    ]);
    subscription.dispose();

    expect(getFlowStatus().graph.pipeline).toBeUndefined();
    expect(phases).toContain("planning:0/1");
    expect(phases).toContain("applying:1/1");
    expect(phases).toContain("reindexing:1/1");
    for (const phase of ["planning", "applying", "reindexing"]) {
      expect(
        lines.some((line) => line.includes(`[LinkIntegrity] phase: ${phase}`)),
      ).toBe(true);
    }
  });

  it("serializes a dirty-buffer fix behind an earlier DocumentSync edit for the same document (AC-007)", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedLinkedPair();
    const { oldAbs, newAbs } = moveTargetOnDisk();
    const indexAbs = path.join(ws, "index.md");
    const dirtyContent = "My unsaved intro\nSee [target](docs/target.md).\n";
    const doc = makeMockDoc(indexAbs, dirtyContent, true);
    (
      vscode.workspace as unknown as { textDocuments: unknown[] }
    ).textDocuments = [doc];
    const applied: string[] = [];
    const applyEdit = jest
      .spyOn(vscode.workspace, "applyEdit")
      .mockImplementation(async (edit: unknown) => {
        const replaces = (edit as { replaces: Array<{ text: string }> })
          .replaces;
        applied.push(replaces[0].text);
        return true;
      });
    const sync = new DocumentSync(() => ({}));
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const prior = sync.enqueueEdit(doc.uri.toString(), async () => {
      await gate;
    });
    const submitting = service.submitMoves([
      {
        workspacePath: ws,
        oldFsPath: oldAbs,
        newFsPath: newAbs,
        source: "explorer",
      },
    ]);

    for (let i = 0; i < 200; i++) {
      if (getFlowStatus().graph.pipeline?.phase === "applying") break;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    expect(getFlowStatus().graph.pipeline?.phase).toBe("applying");
    expect(applyEdit).not.toHaveBeenCalled();

    release();
    await Promise.all([prior, submitting]);
    expect(applyEdit).toHaveBeenCalledTimes(1);
    expect(applied[0]).toContain("My unsaved intro");
    expect(applied[0]).toContain("archive/target.md");
  });

  it("writes a closed file's fix to disk with no dirty TextDocument left behind", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedLinkedPair();
    const { oldAbs, newAbs } = moveTargetOnDisk();
    const openTextDocument = jest.spyOn(vscode.workspace, "openTextDocument");
    const applyEdit = jest.spyOn(vscode.workspace, "applyEdit");

    await service.submitMoves([
      {
        workspacePath: ws,
        oldFsPath: oldAbs,
        newFsPath: newAbs,
        source: "explorer",
      },
    ]);

    expect(fs.readFileSync(path.join(ws, "index.md"), "utf8")).toContain(
      "archive/target.md",
    );
    expect(openTextDocument).not.toHaveBeenCalled();
    expect(applyEdit).not.toHaveBeenCalled();
    expect(vscode.workspace.textDocuments).toEqual([]);
  });

  it("treats a re-apply of the same move (from any source) as a no-op", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedLinkedPair();
    const { oldAbs, newAbs } = moveTargetOnDisk();
    await service.submitMoves([
      {
        workspacePath: ws,
        oldFsPath: oldAbs,
        newFsPath: newAbs,
        source: "explorer",
      },
    ]);
    const fixed = fs.readFileSync(path.join(ws, "index.md"), "utf8");
    const logCount = lines.length;

    await service.submitMoves([
      {
        workspacePath: ws,
        oldFsPath: oldAbs,
        newFsPath: newAbs,
        source: "document",
      },
    ]);

    expect(fs.readFileSync(path.join(ws, "index.md"), "utf8")).toBe(fixed);
    expect(lines.length).toBe(logCount);
    expect(
      db.getAllDocuments().filter((d) => d.path === "archive/target.md"),
    ).toHaveLength(1);
  });
});

describe("Link Integrity Pipeline â€” apply matrix (AC-003)", () => {
  it("merges a fix into a dirty TextDocument buffer from its current text, leaving it dirty", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedLinkedPair();
    const { oldAbs, newAbs } = moveTargetOnDisk();
    const indexAbs = path.join(ws, "index.md");
    const dirtyContent =
      "My unsaved intro\n\nSee [target](docs/target.md) here.\n";
    const doc = makeMockDoc(indexAbs, dirtyContent, true);
    (
      vscode.workspace as unknown as { textDocuments: unknown[] }
    ).textDocuments = [doc];
    const applyEdit = jest
      .spyOn(vscode.workspace, "applyEdit")
      .mockResolvedValue(true);

    await service.submitMoves([
      {
        workspacePath: ws,
        oldFsPath: oldAbs,
        newFsPath: newAbs,
        source: "explorer",
      },
    ]);

    expect(fs.readFileSync(indexAbs, "utf8")).toBe(
      "See [target](docs/target.md) and [[docs/target]] here.\n",
    );
    expect(applyEdit).toHaveBeenCalledTimes(1);
    const applied = applyEdit.mock.calls[0][0] as unknown as {
      replaces: Array<{ text: string }>;
    };
    const nextText = applied.replaces[0].text;
    expect(nextText).toContain("My unsaved intro");
    expect(nextText).toContain("archive/target.md");
    expect(nextText).not.toContain("docs/target.md");
    expect(doc.isDirty).toBe(true);
    expect((doc as unknown as { save: jest.Mock }).save).not.toHaveBeenCalled();
  });

  it("delivers a Flow-webview buffer fix through the document seam", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedLinkedPair();
    const { oldAbs, newAbs } = moveTargetOnDisk();
    const indexAbs = path.join(ws, "index.md");
    const doc = makeMockDoc(
      indexAbs,
      "Draft intro\nSee [target](docs/target.md).\n",
      true,
    );
    (
      vscode.workspace as unknown as { textDocuments: unknown[] }
    ).textDocuments = [doc];
    let delivered: string | undefined;
    const host = registerFlowDocumentHost({
      document: doc,
      deliverBufferEdit: async (content) => {
        delivered = content;
        return true;
      },
    });
    const applyEdit = jest
      .spyOn(vscode.workspace, "applyEdit")
      .mockResolvedValue(true);

    await service.submitMoves([
      {
        workspacePath: ws,
        oldFsPath: oldAbs,
        newFsPath: newAbs,
        source: "document",
      },
    ]);
    host.dispose();

    expect(delivered).toContain("Draft intro");
    expect(delivered).toContain("archive/target.md");
    expect(applyEdit).not.toHaveBeenCalled();
    expect(fs.readFileSync(indexAbs, "utf8")).toContain("docs/target.md");
  });

  it("skips a dirty buffer instead of overwriting edits typed after planning", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedLinkedPair();
    const { oldAbs, newAbs } = moveTargetOnDisk();
    const indexAbs = path.join(ws, "index.md");
    const plannedText = "Planned state\nSee [target](docs/target.md).\n";
    const laterText = "Typed more\nSee [target](docs/target.md).\n";
    let reads = 0;
    const baseDoc = makeMockDoc(indexAbs, plannedText, true);
    const doc = {
      ...baseDoc,
      uri: baseDoc.uri,
      getText: () => {
        reads++;
        return reads <= 1 ? plannedText : laterText;
      },
    } as unknown as vscode.TextDocument;
    (
      vscode.workspace as unknown as { textDocuments: unknown[] }
    ).textDocuments = [doc];
    const applyEdit = jest
      .spyOn(vscode.workspace, "applyEdit")
      .mockResolvedValue(true);

    await service.submitMoves([
      {
        workspacePath: ws,
        oldFsPath: oldAbs,
        newFsPath: newAbs,
        source: "explorer",
      },
    ]);

    expect(applyEdit).not.toHaveBeenCalled();
    expect(fs.readFileSync(indexAbs, "utf8")).toContain("docs/target.md");
    expect(
      lines.some((line) => line.includes("buffer changed during repair")),
    ).toBe(true);
  });

  it("skips and reports a file dirty in two divergent buffers", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedLinkedPair();
    const { oldAbs, newAbs } = moveTargetOnDisk();
    const indexAbs = path.join(ws, "index.md");
    const docA = makeMockDoc(
      indexAbs,
      "One buffer\nSee [target](docs/target.md).\n",
      true,
    );
    const docB = makeMockDoc(
      indexAbs,
      "Other buffer\nSee [target](docs/target.md).\n",
      true,
    );
    (
      vscode.workspace as unknown as { textDocuments: unknown[] }
    ).textDocuments = [docA, docB];
    const applyEdit = jest
      .spyOn(vscode.workspace, "applyEdit")
      .mockResolvedValue(true);
    let delivered: string | undefined;
    const host = registerFlowDocumentHost({
      document: docB,
      deliverBufferEdit: async (content) => {
        delivered = content;
        return true;
      },
    });

    await service.submitMoves([
      {
        workspacePath: ws,
        oldFsPath: oldAbs,
        newFsPath: newAbs,
        source: "explorer",
      },
    ]);
    host.dispose();

    expect(applyEdit).not.toHaveBeenCalled();
    expect(delivered).toBeUndefined();
    expect(fs.readFileSync(indexAbs, "utf8")).toContain("docs/target.md");
    expect(
      lines.some(
        (line) =>
          line.includes("skipped index.md") &&
          line.includes("diverging unsaved buffers"),
      ),
    ).toBe(true);
    expect(db.getDocumentByPath("docs/target.md")).toBeNull();
    expect(db.getDocumentByPath("archive/target.md")).not.toBeNull();
  });
});

describe("Link Integrity Pipeline â€” folder moves (correlation)", () => {
  it("degrades a folded folder decision to individual moves when the folder still has docs", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedMarkdown("docs/a.md", "# A\n");
    seedMarkdown("docs/b.md", "# B\n");
    seedMarkdown("docs/c.md", "# C\n");
    seedMarkdown(
      "index.md",
      "Links: [a](docs/a.md), [b](docs/b.md), [c](docs/c.md).\n",
    );
    db.resolveLinks();
    fs.mkdirSync(path.join(ws, "archive"), { recursive: true });
    const oldA = path.join(ws, "docs", "a.md");
    const oldB = path.join(ws, "docs", "b.md");
    const newA = path.join(ws, "archive", "a.md");
    const newB = path.join(ws, "archive", "b.md");
    fs.renameSync(oldA, newA);
    fs.renameSync(oldB, newB);

    await Promise.all([
      service.handleFileDeleted(ws, makeUri(oldA)),
      service.handleFileDeleted(ws, makeUri(oldB)),
      service.handleFileChanged(ws, makeUri(newA)),
      service.handleFileChanged(ws, makeUri(newB)),
    ]);

    const index = fs.readFileSync(path.join(ws, "index.md"), "utf8");
    expect(index).toContain("archive/a.md");
    expect(index).toContain("archive/b.md");
    expect(index).toContain("docs/c.md");
    expect(index).not.toContain("docs/a.md");
    expect(index).not.toContain("docs/b.md");
    expect(db.getDocumentByPath("archive/a.md")).not.toBeNull();
    expect(db.getDocumentByPath("archive/b.md")).not.toBeNull();
    expect(db.getDocumentByPath("docs/c.md")).not.toBeNull();
    expect(db.getDocumentByPath("docs/a.md")).toBeNull();
    expect(db.getDocumentByPath("docs/b.md")).toBeNull();
  });

  it("moves a whole folder: backlinks re-based and all nested rows migrated", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedMarkdown("docs/one.md", "# One\n");
    seedMarkdown("docs/two.md", "# Two\n");
    seedMarkdown(
      "index.md",
      "Links: [one](docs/one.md), [two](docs/two.md).\n",
    );
    db.resolveLinks();
    const oldOne = path.join(ws, "docs", "one.md");
    const oldTwo = path.join(ws, "docs", "two.md");
    const newOne = path.join(ws, "moved", "one.md");
    const newTwo = path.join(ws, "moved", "two.md");
    fs.mkdirSync(path.join(ws, "moved"), { recursive: true });
    fs.renameSync(oldOne, newOne);
    fs.renameSync(oldTwo, newTwo);
    fs.rmdirSync(path.join(ws, "docs"));

    await Promise.all([
      service.handleFileDeleted(ws, makeUri(oldOne)),
      service.handleFileDeleted(ws, makeUri(oldTwo)),
      service.handleFileChanged(ws, makeUri(newOne)),
      service.handleFileChanged(ws, makeUri(newTwo)),
    ]);

    const index = fs.readFileSync(path.join(ws, "index.md"), "utf8");
    expect(index).toContain("moved/one.md");
    expect(index).toContain("moved/two.md");
    expect(index).not.toContain("docs/one.md");
    expect(index).not.toContain("docs/two.md");
    expect(db.getDocumentByPath("moved/one.md")).not.toBeNull();
    expect(db.getDocumentByPath("moved/two.md")).not.toBeNull();
    expect(db.getDocumentByPath("docs/one.md")).toBeNull();
    expect(db.getDocumentByPath("docs/two.md")).toBeNull();
  });
});

describe("Link Integrity Pipeline â€” auto-fix off (FR-002)", () => {
  it("logs and migrates a move without editing links when the setting is off", async () => {
    const base = extensionConfig.getExtensionConfig();
    const configSpy = jest
      .spyOn(extensionConfig, "getExtensionConfig")
      .mockReturnValue({ ...base, linkGuardianAutoFixOnRename: false });
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedLinkedPair();
    const { oldAbs, newAbs } = moveTargetOnDisk();

    await service.submitMoves([
      {
        workspacePath: ws,
        oldFsPath: oldAbs,
        newFsPath: newAbs,
        source: "explorer",
      },
    ]);
    configSpy.mockRestore();

    expect(fs.readFileSync(path.join(ws, "index.md"), "utf8")).toContain(
      "docs/target.md",
    );
    expect(
      lines.some((line) =>
        line.includes("linkGuardian.autoFixOnRename is off"),
      ),
    ).toBe(true);
    expect(getSuccessFlash()).toBeUndefined();
    expect(db.getDocumentByPath("docs/target.md")).toBeNull();
    expect(db.getDocumentByPath("archive/target.md")).not.toBeNull();
  });
});

describe("Link Integrity Pipeline â€” Explorer rename source", () => {
  it("feeds onDidRenameFiles moves into the pipeline and auto-applies them", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedLinkedPair();
    const { oldAbs, newAbs } = moveTargetOnDisk();
    let listener:
      | ((event: {
          files: Array<{ oldUri: vscode.Uri; newUri: vscode.Uri }>;
        }) => void)
      | undefined;
    (vscode.workspace as unknown as Record<string, unknown>).onDidRenameFiles =
      (cb: typeof listener) => {
        listener = cb;
        return { dispose: jest.fn() };
      };
    jest.spyOn(vscode.workspace, "getWorkspaceFolder").mockReturnValue({
      uri: makeUri(ws),
    } as unknown as vscode.WorkspaceFolder);
    let submitted: Promise<void> = Promise.resolve();
    const context = { subscriptions: [] } as unknown as vscode.ExtensionContext;
    registerRenameGuard(context, (moves) => {
      submitted = service!.submitMoves(moves);
      return submitted;
    });

    listener?.({
      files: [{ oldUri: makeUri(oldAbs), newUri: makeUri(newAbs) }],
    });
    await submitted;
    delete (vscode.workspace as unknown as Record<string, unknown>)
      .onDidRenameFiles;

    expect(fs.readFileSync(path.join(ws, "index.md"), "utf8")).toContain(
      "archive/target.md",
    );
  });
});
