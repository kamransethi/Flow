/**
 * Integration tests for external heading coverage (spec 202 Phase 4:
 * T010–T011, FR-006, AC-006).
 *
 * Real temp workspace + real GraphDatabase; VS Code APIs go through the
 * automatic jest mock. External heading edits arrive as raw watcher changes
 * (`handleFileChanged`); the save path is driven through the registered
 * `onWillSaveTextDocument` / `onDidSaveTextDocument` listeners.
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
import {
  isHeadingSaveInFlight,
  registerHeadingRenameGuard,
} from "../../../../features/flow/linkGuardian/headingRenameGuardListener";
import * as extensionConfig from "../../../../config/extensionConfig";
import { getFlowOutputChannel } from "../../../../features/flow/statusBar";
import {
  getSuccessFlash,
  resetSuccessFlashForTests,
} from "../../../../core/successFlash";

const BEFORE = ["# Guide", "", "## Setup", "", "Install the tool.", ""].join(
  "\n",
);
const RENAMED = BEFORE.replace("## Setup", "## Setup steps");
const DISSIMILAR = BEFORE.replace("## Setup", "## Configuration");
const REMOVED = ["# Guide", "", "Install the tool.", ""].join("\n");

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

function seedGuide(): void {
  seedMarkdown("docs/guide.md", BEFORE);
  seedMarkdown(
    "index.md",
    "See [setup](docs/guide.md#setup) and [[docs/guide#setup]] here.\n",
  );
  db.resolveLinks();
}

async function waitFor(check: () => boolean, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error("Timed out waiting for heading pipeline condition");
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function makeMockDoc(
  fsPath: string,
  getText: () => string,
  dirty = false,
): vscode.TextDocument {
  return {
    uri: makeUri(fsPath),
    fileName: fsPath,
    isDirty: dirty,
    getText,
    positionAt: (offset: number) => ({ line: 0, character: offset }),
    save: jest.fn(async () => true),
  } as unknown as vscode.TextDocument;
}

beforeEach(async () => {
  ws = fs.mkdtempSync(path.join(os.tmpdir(), "flow-headings-"));
  db = new GraphDatabase();
  await db.open(ws);
  _setWikilinkDatabaseForTest(ws, db);
  (vscode.workspace as unknown as { textDocuments: unknown[] }).textDocuments =
    [];
  lines.length = 0;
  (vscode.window.showWarningMessage as jest.Mock).mockReset();
  (vscode.window.showInformationMessage as jest.Mock).mockReset();
  resetSuccessFlashForTests();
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
  (
    vscode.workspace as unknown as Record<string, unknown>
  ).onWillSaveTextDocument = undefined;
  (
    vscode.workspace as unknown as Record<string, unknown>
  ).onDidSaveTextDocument = undefined;
  (vscode.workspace as unknown as { textDocuments: unknown[] }).textDocuments =
    [];
  jest.restoreAllMocks();
  fs.rmSync(ws, { recursive: true, force: true });
});

describe("External heading change (FR-006, AC-006)", () => {
  it("repairs markdown and wikilink anchors on disk from a watcher change, logs, and re-indexes", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedGuide();
    const guideAbs = path.join(ws, "docs", "guide.md");
    const anchorAbs = path.join(ws, "index.md");
    fs.writeFileSync(guideAbs, RENAMED, "utf8");

    await service.handleFileChanged(ws, makeUri(guideAbs));

    const anchor = fs.readFileSync(anchorAbs, "utf8");
    expect(anchor).toContain("docs/guide.md#setup-steps");
    expect(anchor).toContain("[[docs/guide#setup-steps]]");
    expect(anchor).not.toContain("#setup)");
    expect(anchor).not.toContain("#setup]]");

    expect(
      lines.some((line) =>
        line.includes("Heading rename: docs/guide.md #setup → #setup-steps"),
      ),
    ).toBe(true);
    expect(lines.some((line) => line.includes("index.md:1"))).toBe(true);
    expect(
      lines.some((line) => line.includes("Fixed 2 anchors in 1 file.")),
    ).toBe(true);
    expect(getSuccessFlash()?.message).toBe("Fixed 2 anchors in 1 file");

    expect(db.getStoredHeadings("docs/guide.md")?.map((h) => h.slug)).toEqual([
      "guide",
      "setup-steps",
    ]);
    expect(
      db
        .getAllMarkdownLinks()
        .some((l) => l.rawTarget.includes("#setup-steps")),
    ).toBe(true);

    // A second watcher pass over the same content is a no-op (no double fix).
    const logCount = lines.length;
    await service.handleFileChanged(ws, makeUri(guideAbs));
    expect(fs.readFileSync(anchorAbs, "utf8")).toBe(anchor);
    expect(
      lines.filter((line) => line.includes("Heading rename:")).length,
    ).toBe(1);
    expect(lines.length).toBe(logCount);
  });

  it("reports a removed heading with backlinks once and edits no content", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedGuide();
    const guideAbs = path.join(ws, "docs", "guide.md");
    const anchorAbs = path.join(ws, "index.md");
    const originalAnchor = fs.readFileSync(anchorAbs, "utf8");
    fs.writeFileSync(guideAbs, REMOVED, "utf8");

    await service.handleFileChanged(ws, makeUri(guideAbs));

    expect(fs.readFileSync(anchorAbs, "utf8")).toBe(originalAnchor);
    expect(
      lines.some((line) =>
        line.includes("Heading removed: docs/guide.md #setup"),
      ),
    ).toBe(true);
    expect(vscode.window.showWarningMessage).toHaveBeenCalledTimes(1);
    expect(db.getStoredHeadings("docs/guide.md")?.map((h) => h.slug)).toEqual([
      "guide",
    ]);
  });

  it("indexes an external heading removal without waiting for its warning", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedGuide();
    const guideAbs = path.join(ws, "docs", "guide.md");
    fs.writeFileSync(guideAbs, REMOVED, "utf8");
    const warning = deferred<string | undefined>();
    (vscode.window.showWarningMessage as jest.Mock).mockReturnValue(
      warning.promise,
    );

    await service.handleFileChanged(ws, makeUri(guideAbs));

    expect(vscode.window.showWarningMessage).toHaveBeenCalledTimes(1);
    expect(
      lines.some((line) =>
        line.includes("Heading removed: docs/guide.md #setup"),
      ),
    ).toBe(true);
    expect(db.getStoredHeadings("docs/guide.md")?.map((h) => h.slug)).toEqual([
      "guide",
    ]);
    warning.resolve("Dismiss");
  });

  it("does not guess on a dissimilar external rename (no body signal from stored headings)", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedGuide();
    const guideAbs = path.join(ws, "docs", "guide.md");
    const anchorAbs = path.join(ws, "index.md");
    const originalAnchor = fs.readFileSync(anchorAbs, "utf8");
    fs.writeFileSync(guideAbs, DISSIMILAR, "utf8");

    await service.handleFileChanged(ws, makeUri(guideAbs));

    expect(fs.readFileSync(anchorAbs, "utf8")).toBe(originalAnchor);
    expect(lines.some((line) => line.includes("Heading rename:"))).toBe(false);
    expect(db.getStoredHeadings("docs/guide.md")?.map((h) => h.slug)).toEqual([
      "guide",
      "configuration",
    ]);
  });

  it("does not repair or report external heading changes when the setting is off", async () => {
    const base = extensionConfig.getExtensionConfig();
    const configSpy = jest
      .spyOn(extensionConfig, "getExtensionConfig")
      .mockReturnValue({ ...base, linkGuardianHeadingRenameRepair: false });
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedGuide();
    const guideAbs = path.join(ws, "docs", "guide.md");
    const anchorAbs = path.join(ws, "index.md");
    const originalAnchor = fs.readFileSync(anchorAbs, "utf8");
    fs.writeFileSync(guideAbs, RENAMED, "utf8");

    await service.handleFileChanged(ws, makeUri(guideAbs));
    configSpy.mockRestore();

    expect(fs.readFileSync(anchorAbs, "utf8")).toBe(originalAnchor);
    expect(lines.some((line) => line.includes("Heading rename:"))).toBe(false);
    expect(db.getStoredHeadings("docs/guide.md")?.map((h) => h.slug)).toEqual([
      "guide",
      "setup-steps",
    ]);
  });
});

function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
} {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

function setupSaveHarness(): {
  willSave: (doc: vscode.TextDocument) => void;
  didSave: (doc: vscode.TextDocument) => void;
  applyEdit: jest.SpyInstance;
} {
  let willSave:
    | ((event: { document: vscode.TextDocument; reason: number }) => void)
    | undefined;
  let didSave: ((doc: vscode.TextDocument) => void) | undefined;
  (
    vscode.workspace as unknown as Record<string, unknown>
  ).onWillSaveTextDocument = (cb: typeof willSave) => {
    willSave = cb;
    return { dispose: jest.fn() };
  };
  (
    vscode.workspace as unknown as Record<string, unknown>
  ).onDidSaveTextDocument = (cb: typeof didSave) => {
    didSave = cb;
    return { dispose: jest.fn() };
  };
  const uriPrefix = makeUri(ws).toString();
  jest.spyOn(vscode.Uri, "parse").mockImplementation((key: string) => {
    const rel = key.startsWith(uriPrefix)
      ? key.slice(uriPrefix.length).replace(/^\/+/, "")
      : "";
    return makeUri(rel ? path.join(ws, ...rel.split("/")) : ws);
  });
  jest.spyOn(vscode.workspace, "getWorkspaceFolder").mockReturnValue({
    uri: makeUri(ws),
  } as unknown as vscode.WorkspaceFolder);
  const applyEdit = jest
    .spyOn(vscode.workspace, "applyEdit")
    .mockResolvedValue(true);
  const context = {
    subscriptions: [],
  } as unknown as vscode.ExtensionContext;
  registerHeadingRenameGuard(
    context,
    (workspacePath) => (workspacePath === ws ? db : undefined),
    (workspacePath, relPath, action) =>
      service!.applyHeadingAction(workspacePath, relPath, action),
  );
  return {
    willSave: (doc) =>
      willSave?.({
        document: doc,
        reason: vscode.TextDocumentSaveReason.Manual,
      }),
    didSave: (doc) => didSave?.(doc),
    applyEdit,
  };
}

describe("Save-path heading repairs and dedupe (FR-006)", () => {
  it("auto-applies a save-time heading repair through the apply matrix without a prompt, and the watcher pass does not repair twice", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedGuide();
    const guideAbs = path.join(ws, "docs", "guide.md");
    const anchorAbs = path.join(ws, "index.md");
    const harness = setupSaveHarness();
    const doc = makeMockDoc(guideAbs, () => RENAMED);

    // will-save captures the disk baseline, then the save lands.
    harness.willSave(doc);
    fs.writeFileSync(guideAbs, RENAMED, "utf8");
    harness.didSave(doc);

    await waitFor(
      () =>
        fs.readFileSync(anchorAbs, "utf8").includes("#setup-steps") &&
        db
          .getAllMarkdownLinks()
          .some((l) => l.rawTarget.includes("#setup-steps")),
    );
    expect(fs.readFileSync(anchorAbs, "utf8")).toContain(
      "[[docs/guide#setup-steps]]",
    );
    expect(vscode.window.showInformationMessage).not.toHaveBeenCalled();
    expect(harness.applyEdit).not.toHaveBeenCalled();
    expect(
      lines.filter((line) => line.includes("Heading rename:")).length,
    ).toBe(1);
    expect(getSuccessFlash()?.message).toBe("Fixed 2 anchors in 1 file");

    // The watcher's flush for the same save finds no anchors left on the old
    // slug: no second edit or log.
    const anchor = fs.readFileSync(anchorAbs, "utf8");
    const logCount = lines.length;
    await service.handleFileChanged(ws, makeUri(guideAbs));
    expect(fs.readFileSync(anchorAbs, "utf8")).toBe(anchor);
    expect(harness.applyEdit).not.toHaveBeenCalled();
    expect(
      lines.filter((line) => line.includes("Heading rename:")).length,
    ).toBe(1);
    expect(lines.length).toBe(logCount);
    expect(db.getStoredHeadings("docs/guide.md")?.map((h) => h.slug)).toEqual([
      "guide",
      "setup-steps",
    ]);
  });

  it("merges a save-time heading repair into a dirty TextDocument buffer and leaves it dirty", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedGuide();
    const guideAbs = path.join(ws, "docs", "guide.md");
    const anchorAbs = path.join(ws, "index.md");
    const originalDisk = fs.readFileSync(anchorAbs, "utf8");
    const dirtyContent = `My unsaved intro\n${originalDisk}`;
    const anchorDoc = makeMockDoc(anchorAbs, () => dirtyContent, true);
    (
      vscode.workspace as unknown as { textDocuments: unknown[] }
    ).textDocuments = [anchorDoc];
    const harness = setupSaveHarness();
    const applied: string[] = [];
    harness.applyEdit.mockImplementation(async (edit: unknown) => {
      const replaces = (edit as { replaces: Array<{ text: string }> }).replaces;
      applied.push(replaces[0].text);
      return true;
    });
    const doc = makeMockDoc(guideAbs, () => RENAMED);
    harness.willSave(doc);
    fs.writeFileSync(guideAbs, RENAMED, "utf8");
    harness.didSave(doc);

    await waitFor(
      () =>
        applied.length === 1 &&
        lines.some((line) => line.includes("Heading rename:")),
    );
    expect(applied[0]).toContain("My unsaved intro");
    expect(applied[0]).toContain("docs/guide.md#setup-steps");
    expect(applied[0]).toContain("[[docs/guide#setup-steps]]");
    expect(fs.readFileSync(anchorAbs, "utf8")).toBe(originalDisk);
    expect(
      (anchorDoc as unknown as { save: jest.Mock }).save,
    ).not.toHaveBeenCalled();
    expect(vscode.window.showInformationMessage).not.toHaveBeenCalled();
  });

  it("reports a removed heading on save once, does not block indexing, and edits nothing", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedGuide();
    const guideAbs = path.join(ws, "docs", "guide.md");
    const anchorAbs = path.join(ws, "index.md");
    const harness = setupSaveHarness();
    const warning = deferred<string | undefined>();
    (vscode.window.showWarningMessage as jest.Mock).mockReturnValue(
      warning.promise,
    );
    const anchorBefore = fs.readFileSync(anchorAbs, "utf8");
    const doc = makeMockDoc(guideAbs, () => REMOVED);
    harness.willSave(doc);
    fs.writeFileSync(guideAbs, REMOVED, "utf8");
    harness.didSave(doc);
    await waitFor(
      () =>
        (vscode.window.showWarningMessage as jest.Mock).mock.calls.length > 0,
    );
    // The save action settled, but the watcher has not indexed yet: the
    // suppression holds until the flush runs, so removals cannot double-report.
    expect(isHeadingSaveInFlight(guideAbs)).toBe(true);

    await service.handleFileChanged(ws, makeUri(guideAbs));
    expect(isHeadingSaveInFlight(guideAbs)).toBe(false);
    expect(vscode.window.showWarningMessage).toHaveBeenCalledTimes(1);
    expect(
      lines.filter((line) => line.includes("Heading removed:")).length,
    ).toBe(1);
    expect(harness.applyEdit).not.toHaveBeenCalled();
    expect(fs.readFileSync(anchorAbs, "utf8")).toBe(anchorBefore);
    expect(db.getStoredHeadings("docs/guide.md")?.map((h) => h.slug)).toEqual([
      "guide",
    ]);
    warning.resolve("Dismiss");
  });

  it("suppresses the watcher heading path while a save-time repair is in flight", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedGuide();
    const guideAbs = path.join(ws, "docs", "guide.md");
    const anchorAbs = path.join(ws, "index.md");
    const originalDisk = fs.readFileSync(anchorAbs, "utf8");
    const anchorDoc = makeMockDoc(
      anchorAbs,
      () => `Draft\n${originalDisk}`,
      true,
    );
    (
      vscode.workspace as unknown as { textDocuments: unknown[] }
    ).textDocuments = [anchorDoc];
    const harness = setupSaveHarness();
    const applyGate = deferred<boolean>();
    harness.applyEdit.mockImplementation(() => applyGate.promise);
    const doc = makeMockDoc(guideAbs, () => RENAMED);
    harness.willSave(doc);
    fs.writeFileSync(guideAbs, RENAMED, "utf8");
    harness.didSave(doc);
    await waitFor(() => harness.applyEdit.mock.calls.length > 0);

    // Watcher flush arrives while the repair waits on the buffer apply: it
    // indexes the file but does not preempt or duplicate the repair.
    await service.handleFileChanged(ws, makeUri(guideAbs));
    expect(lines.some((line) => line.includes("Heading rename:"))).toBe(false);
    expect(db.getStoredHeadings("docs/guide.md")?.map((h) => h.slug)).toEqual([
      "guide",
      "setup-steps",
    ]);

    applyGate.resolve(true);
    await waitFor(
      () =>
        lines.some((line) => line.includes("Heading rename:")) &&
        !isHeadingSaveInFlight(guideAbs),
    );
    expect(harness.applyEdit).toHaveBeenCalledTimes(1);
    expect(
      lines.filter((line) => line.includes("Heading rename:")).length,
    ).toBe(1);
  });
});
