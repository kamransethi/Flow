/**
 * Integration tests for the Link Integrity Pipeline's ambiguity and delete
 * paths (spec 202 Phase 3: T007–T009, FR-004/FR-005, AC-004/AC-005).
 *
 * Real temp workspace + real GraphDatabase; VS Code APIs go through the
 * automatic jest mock. External deletes are driven as raw watcher events.
 */

import * as crypto from "crypto";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";
import { GraphDatabase } from "../../../../core/graph/database";
import { indexDocumentContent } from "../../../../core/graph/indexer";
import { issuesFromHealth } from "../../../../core/graph/linkHealthModel";
import { FlowIndexService } from "../../../../features/flow/flowIndexService";
import {
  _setWikilinkDatabaseForTest,
  _deleteWikilinkDatabaseForTest,
} from "../../../../features/flow/flowWikilinkQueries";
import { getFlowOutputChannel } from "../../../../features/flow/statusBar";
import { fixCandidatesFor } from "../../../../features/flow/linkGuardian/linkHealthFix";
import type { LinkHealthDeps } from "../../../../features/flow/linkGuardian/linkHealthStore";
import { setActiveWebviewPanel } from "../../../../core/activeWebview";
import { MessageType } from "../../../../shared/messageTypes";
import * as extensionConfig from "../../../../config/extensionConfig";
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

function linkHealthDeps(): LinkHealthDeps {
  return {
    workspacePaths: () => [ws],
    getDb: () => db,
    onIndexChange: () => ({ dispose: () => undefined }),
    reindexFile: async () => undefined,
    findFilesNamed: async () => [],
    readFile: (abs) => {
      try {
        return fs.readFileSync(abs, "utf8");
      } catch {
        return null;
      }
    },
  };
}

beforeEach(async () => {
  ws = fs.mkdtempSync(path.join(os.tmpdir(), "flow-link-deletes-"));
  db = new GraphDatabase();
  await db.open(ws);
  _setWikilinkDatabaseForTest(ws, db);
  (vscode.workspace as unknown as { textDocuments: unknown[] }).textDocuments =
    [];
  lines.length = 0;
  (vscode.window.showWarningMessage as jest.Mock).mockReset();
  setActiveWebviewPanel(undefined);
  jest
    .spyOn(getFlowOutputChannel(), "appendLine")
    .mockImplementation((line: string) => {
      lines.push(line);
    });
});

afterEach(() => {
  service?.dispose();
  service = undefined;
  setActiveWebviewPanel(undefined);
  _deleteWikilinkDatabaseForTest(ws);
  db.close();
  resetSuccessFlashForTests();
  (vscode.workspace as unknown as { textDocuments: unknown[] }).textDocuments =
    [];
  jest.restoreAllMocks();
  fs.rmSync(ws, { recursive: true, force: true });
});

describe("Delete impact report (FR-005, AC-005)", () => {
  it("reports an external delete with 2 backlinks exactly once, logging per link", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedMarkdown("docs/target.md", "# Target\n\nBody\n");
    seedMarkdown(
      "index.md",
      "See [target](docs/target.md) and [[docs/target]] here.\n",
    );
    db.resolveLinks();
    const indexContent = fs.readFileSync(path.join(ws, "index.md"), "utf8");
    const targetAbs = path.join(ws, "docs", "target.md");
    fs.unlinkSync(targetAbs);

    await service.handleFileDeleted(ws, makeUri(targetAbs));

    expect(fs.readFileSync(path.join(ws, "index.md"), "utf8")).toBe(
      indexContent,
    );
    const headers = lines.filter((line) => line.includes("Deleted:"));
    expect(headers).toHaveLength(1);
    expect(headers[0]).toContain("docs/target.md");
    expect(headers[0]).toContain("2 reference(s) now broken");
    expect(lines.some((line) => line.includes("index.md:1"))).toBe(true);
    expect(lines.some((line) => line.includes("[[docs/target]]"))).toBe(true);
    expect(vscode.window.showWarningMessage).toHaveBeenCalledTimes(1);
    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      '"target.md" was deleted — 2 links now broken.',
      "Show details",
    );
    expect(db.getDocumentByPath("docs/target.md")).toBeNull();
    const broken = db.getLinkHealth().broken;
    expect(
      broken.some(
        (b) =>
          b.from === "index.md" &&
          b.linkType === "markdown" &&
          b.target === "docs/target.md",
      ),
    ).toBe(true);
  });

  it("reports a deleted folder containing N linked files once, not per file", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedMarkdown("docs/a.md", "# A\n");
    seedMarkdown("docs/b.md", "# B\n");
    seedMarkdown("index.md", "Links: [a](docs/a.md) and [b](docs/b.md).\n");
    db.resolveLinks();
    const indexContent = fs.readFileSync(path.join(ws, "index.md"), "utf8");
    const aAbs = path.join(ws, "docs", "a.md");
    const bAbs = path.join(ws, "docs", "b.md");
    fs.rmSync(path.join(ws, "docs"), { recursive: true, force: true });

    await Promise.all([
      service.handleFileDeleted(ws, makeUri(aAbs)),
      service.handleFileDeleted(ws, makeUri(bAbs)),
    ]);

    expect(fs.readFileSync(path.join(ws, "index.md"), "utf8")).toBe(
      indexContent,
    );
    const headers = lines.filter((line) => line.includes("Deleted:"));
    expect(headers).toHaveLength(1);
    expect(headers[0]).toContain("Deleted: docs");
    expect(headers[0]).toContain("2 reference(s) now broken");
    expect(vscode.window.showWarningMessage).toHaveBeenCalledTimes(1);
    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      '"docs" was deleted — 2 links now broken.',
      "Show details",
    );
    expect(db.getDocumentByPath("docs/a.md")).toBeNull();
    expect(db.getDocumentByPath("docs/b.md")).toBeNull();
  });

  it("reports a folder with linked non-markdown resources once, not per resource event", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    const docsDir = path.join(ws, "docs");
    fs.mkdirSync(docsDir, { recursive: true });
    const oneAbs = path.join(docsDir, "one.png");
    const twoAbs = path.join(docsDir, "two.png");
    fs.writeFileSync(oneAbs, "png", "utf8");
    fs.writeFileSync(twoAbs, "png", "utf8");
    seedMarkdown(
      "index.md",
      "Images: ![one](docs/one.png) and ![two](docs/two.png).\n",
    );
    db.resolveLinks();
    fs.rmSync(docsDir, { recursive: true, force: true });

    await Promise.all([
      service.handleFileDeleted(ws, makeUri(oneAbs)),
      service.handleFileDeleted(ws, makeUri(twoAbs)),
    ]);

    const headers = lines.filter((line) => line.includes("Deleted:"));
    expect(headers).toHaveLength(1);
    expect(headers[0]).toContain("Deleted: docs");
    expect(headers[0]).toContain("2 reference(s) now broken");
    expect(vscode.window.showWarningMessage).toHaveBeenCalledTimes(1);
  });

  it("reports a mixed markdown + resource folder once across immediate and correlated deletes", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    fs.mkdirSync(path.join(ws, "docs"), { recursive: true });
    fs.writeFileSync(path.join(ws, "docs", "img.png"), "png", "utf8");
    seedMarkdown("docs/a.md", "![img](img.png)\n");
    seedMarkdown("index.md", "See [a](docs/a.md) and ![img](docs/img.png).\n");
    db.resolveLinks();
    const aAbs = path.join(ws, "docs", "a.md");
    const imgAbs = path.join(ws, "docs", "img.png");
    fs.rmSync(path.join(ws, "docs"), { recursive: true, force: true });

    await Promise.all([
      service.handleFileDeleted(ws, makeUri(imgAbs)),
      service.handleFileDeleted(ws, makeUri(aAbs)),
    ]);

    const headers = lines.filter((line) => line.includes("Deleted:"));
    expect(headers).toHaveLength(1);
    expect(headers[0]).toContain("Deleted: docs");
    expect(headers[0]).toContain("2 reference(s) now broken");
    expect(lines.some((line) => line.startsWith("  docs/a.md:"))).toBe(false);
    expect(vscode.window.showWarningMessage).toHaveBeenCalledTimes(1);
    expect(db.getDocumentByPath("docs/a.md")).toBeNull();
  });

  it("opens the delete-impact dialog through the typed webview seam on Show details", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedMarkdown("docs/target.md", "# Target\n");
    seedMarkdown("index.md", "See [target](docs/target.md).\n");
    db.resolveLinks();
    const targetAbs = path.join(ws, "docs", "target.md");
    fs.unlinkSync(targetAbs);
    (vscode.window.showWarningMessage as jest.Mock).mockResolvedValueOnce(
      "Show details",
    );
    const postMessage = jest.fn(async () => true);
    setActiveWebviewPanel({ webview: { postMessage } } as never);

    await service.handleFileDeleted(ws, makeUri(targetAbs));
    await Promise.resolve();

    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.OPEN_DELETE_IMPACT_DIALOG,
      deletedPath: "docs/target.md",
      affected: [
        {
          sourcePath: "index.md",
          lineNumber: 1,
          context: "See [target](docs/target.md).",
        },
      ],
    });
  });

  it("still logs impact when warnOnDelete is off but does not surface a warning", async () => {
    const base = extensionConfig.getExtensionConfig();
    jest
      .spyOn(extensionConfig, "getExtensionConfig")
      .mockReturnValue({ ...base, linkGuardianWarnOnDelete: false });
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedMarkdown("docs/target.md", "# Target\n");
    seedMarkdown("index.md", "See [target](docs/target.md).\n");
    db.resolveLinks();
    const targetAbs = path.join(ws, "docs", "target.md");
    fs.unlinkSync(targetAbs);

    await service.handleFileDeleted(ws, makeUri(targetAbs));

    expect(lines.filter((line) => line.includes("Deleted:"))).toHaveLength(1);
    expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
  });
});

describe("Ambiguity routing (FR-004, AC-004)", () => {
  it("applies no content edit for a rename-with-edit and leaves fix candidates in the broken-links model", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedMarkdown("docs/target.md", "# Target\n\nBody\n");
    seedMarkdown(
      "index.md",
      "See [target](docs/target.md) and [[docs/target]] here.\n",
    );
    db.resolveLinks();
    const indexContent = fs.readFileSync(path.join(ws, "index.md"), "utf8");
    const oldAbs = path.join(ws, "docs", "target.md");
    const newAbs = path.join(ws, "archive", "target.md");
    fs.mkdirSync(path.dirname(newAbs), { recursive: true });
    fs.renameSync(oldAbs, newAbs);
    fs.writeFileSync(newAbs, "# Target\n\nEdited body\n", "utf8");

    await Promise.all([
      service.handleFileDeleted(ws, makeUri(oldAbs)),
      service.handleFileChanged(ws, makeUri(newAbs)),
    ]);

    expect(fs.readFileSync(path.join(ws, "index.md"), "utf8")).toBe(
      indexContent,
    );
    expect(lines.some((line) => line.includes("Move:"))).toBe(false);
    expect(lines.some((line) => line.includes("Fixed "))).toBe(false);
    expect(getSuccessFlash()).toBeUndefined();
    expect(db.getDocumentByPath("docs/target.md")).toBeNull();
    expect(db.getDocumentByPath("archive/target.md")).not.toBeNull();

    const health = db.getLinkHealth();
    expect(
      health.broken.some(
        (b) =>
          b.from === "index.md" &&
          b.linkType === "markdown" &&
          b.target === "docs/target.md",
      ),
    ).toBe(true);
    const issues = issuesFromHealth(ws, health);
    const markdownIssue = issues.find(
      (issue) => issue.file === "index.md" && issue.linkType === "markdown",
    );
    expect(markdownIssue).toBeDefined();
    const candidates = await fixCandidatesFor(markdownIssue!, linkHealthDeps());
    expect(candidates).toContainEqual({
      kind: "path",
      relPath: "archive/target.md",
    });
  });

  it("does not pair a create whose hash matches multiple deleted docs and edits no content", async () => {
    service = new FlowIndexService({
      correlationWindowMs: 200,
      changeDebounceMs: 5,
    });
    seedMarkdown("alpha/a.md", "# Same\n\nBody\n");
    seedMarkdown("beta/b.md", "# Same\n\nBody\n");
    seedMarkdown("index.md", "Links: [a](alpha/a.md) and [b](beta/b.md).\n");
    db.resolveLinks();
    const indexContent = fs.readFileSync(path.join(ws, "index.md"), "utf8");
    const aAbs = path.join(ws, "alpha", "a.md");
    const bAbs = path.join(ws, "beta", "b.md");
    const cAbs = path.join(ws, "moved", "c.md");
    fs.mkdirSync(path.dirname(cAbs), { recursive: true });
    fs.writeFileSync(cAbs, "# Same\n\nBody\n", "utf8");
    fs.unlinkSync(aAbs);
    fs.unlinkSync(bAbs);

    await Promise.all([
      service.handleFileDeleted(ws, makeUri(aAbs)),
      service.handleFileDeleted(ws, makeUri(bAbs)),
      service.handleFileChanged(ws, makeUri(cAbs)),
    ]);

    expect(fs.readFileSync(path.join(ws, "index.md"), "utf8")).toBe(
      indexContent,
    );
    expect(lines.some((line) => line.includes("Move:"))).toBe(false);
    expect(lines.some((line) => line.includes("Fixed "))).toBe(false);
    expect(getSuccessFlash()).toBeUndefined();
    expect(db.getDocumentByPath("alpha/a.md")).toBeNull();
    expect(db.getDocumentByPath("beta/b.md")).toBeNull();
    expect(db.getDocumentByPath("moved/c.md")).not.toBeNull();
    const broken = db.getLinkHealth().broken;
    expect(
      broken.some(
        (b) =>
          b.from === "index.md" &&
          b.linkType === "markdown" &&
          b.target === "alpha/a.md",
      ),
    ).toBe(true);
    expect(
      broken.some(
        (b) =>
          b.from === "index.md" &&
          b.linkType === "markdown" &&
          b.target === "beta/b.md",
      ),
    ).toBe(true);
  });
});
