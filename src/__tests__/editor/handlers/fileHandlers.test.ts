/**
 * Tests for fileHandlers.ts — focuses on handlers that have clear
 * input/output contracts and are practical to unit-test without a real
 * workspace on disk.
 *
 * Tests that require real file-system access (handleOpenFileLink + directory
 * targets) live in fileHandlers.directoryLink.test.ts.
 */

import * as vscode from "vscode";
import {
  handleSearchFiles,
  handleGetMarkdownFiles,
  handleGetWorkspaceFiles,
  registerFileHandlers,
} from "../../../editor/handlers/fileHandlers";
import { MessageType } from "../../../shared/messageTypes";
import { disposeWorkspaceFileIndex } from "../../../services/workspaceFileIndex";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";

beforeEach(() => {
  jest.clearAllMocks();
  disposeWorkspaceFileIndex();
});

// ── registerFileHandlers ─────────────────────────────────────────────────────

describe("registerFileHandlers", () => {
  it("registers SEARCH_FILES handler", () => {
    const router = makeRouter();
    registerFileHandlers(router as never);
    expect(router.handlers.has(MessageType.SEARCH_FILES)).toBe(true);
  });

  it("registers GET_MARKDOWN_FILES handler", () => {
    const router = makeRouter();
    registerFileHandlers(router as never);
    expect(router.handlers.has(MessageType.GET_MARKDOWN_FILES)).toBe(true);
  });

  it("registers OPEN_FILE_AT_LOCATION handler", () => {
    const router = makeRouter();
    registerFileHandlers(router as never);
    expect(router.handlers.has(MessageType.OPEN_FILE_AT_LOCATION)).toBe(true);
  });
});

// ── handleSearchFiles ────────────────────────────────────────────────────────

describe("handleSearchFiles — empty query", () => {
  it("posts FILE_SEARCH_RESULTS with empty results when query is blank", async () => {
    const ctx = buildTestContext();

    await handleSearchFiles(
      { type: MessageType.SEARCH_FILES, query: "", requestId: 42 },
      ctx,
    );

    expect(ctx.sent).toEqual([
      { type: MessageType.FILE_SEARCH_RESULTS, results: [], requestId: 42 },
    ]);
  });
});

describe("handleSearchFiles — no workspace folders", () => {
  it("posts empty results when no workspace is open", async () => {
    // Ensure workspaceFolders returns empty
    (vscode.workspace as any).workspaceFolders = [];
    const ctx = buildTestContext();

    await handleSearchFiles(
      { type: MessageType.SEARCH_FILES, query: "readme", requestId: 1 },
      ctx,
    );

    expect(ctx.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.FILE_SEARCH_RESULTS,
        results: [],
      }),
    );

    (vscode.workspace as any).workspaceFolders = undefined;
  });
});

describe("handleSearchFiles — with matching files", () => {
  it("returns matching files when workspace contains them", async () => {
    (vscode.workspace as any).workspaceFolders = [
      { uri: vscode.Uri.file("/workspace"), name: "ws", index: 0 },
    ];
    jest
      .spyOn(vscode.workspace, "findFiles")
      .mockResolvedValue([
        vscode.Uri.file("/workspace/notes/readme.md") as any,
        vscode.Uri.file("/workspace/src/index.ts") as any,
      ]);

    const ctx = buildTestContext({
      document: {
        uri: vscode.Uri.file("/workspace/doc.md") as any,
        getText: jest.fn(() => ""),
        languageId: "markdown",
        fileName: "/workspace/doc.md",
        lineCount: 1,
        lineAt: jest.fn(),
        positionAt: jest.fn(),
      } as any,
    });

    await handleSearchFiles(
      { type: MessageType.SEARCH_FILES, query: "readme", requestId: 2 },
      ctx,
    );

    const [result] = ctx.sent as any[];
    expect(result.type).toBe(MessageType.FILE_SEARCH_RESULTS);
    expect(result.results.length).toBeGreaterThan(0);
    expect(result.results[0].filename).toMatch(/readme/i);

    (vscode.workspace as any).workspaceFolders = undefined;
  });
});

describe("handleSearchFiles — ranked by the host (spec 173)", () => {
  const docCtx = () =>
    buildTestContext({
      document: {
        uri: vscode.Uri.file("/workspace/notes/doc.md") as any,
        getText: jest.fn(() => ""),
        languageId: "markdown",
        fileName: "/workspace/notes/doc.md",
        lineCount: 1,
        lineAt: jest.fn(),
        positionAt: jest.fn(),
      } as any,
    });

  beforeEach(() => {
    (vscode.workspace as any).workspaceFolders = [
      { uri: vscode.Uri.file("/workspace"), name: "ws", index: 0 },
    ];
    jest
      .spyOn(vscode.workspace, "findFiles")
      .mockResolvedValue([
        vscode.Uri.file("/workspace/notes/doc.md") as any,
        vscode.Uri.file("/workspace/notes/sibling.md") as any,
        vscode.Uri.file("/workspace/notes/diagram.png") as any,
        vscode.Uri.file("/workspace/src/index.ts") as any,
      ]);
    jest.spyOn(vscode.workspace.fs, "stat").mockResolvedValue({
      type: vscode.FileType.File,
      ctime: 0,
      mtime: 1,
      size: 1,
    } as any);
  });

  afterEach(() => {
    (vscode.workspace as any).workspaceFolders = undefined;
  });

  it("empty query: grouped rows, document excluded, document-relative paths", async () => {
    const ctx = docCtx();
    await handleSearchFiles(
      { type: MessageType.SEARCH_FILES, query: "", requestId: 7 },
      ctx,
    );
    const [msg] = ctx.sent as any[];
    const rows = msg.results as Array<{ path: string; group: string }>;
    expect(msg.requestId).toBe(7);
    expect(rows.map((r) => r.path)).not.toContain("doc.md");
    expect(rows.find((r) => r.path === "sibling.md")?.group).toBe("nearby");
    expect(rows.find((r) => r.path === "../src/index.ts")?.group).toBe(
      "workspace",
    );
  });

  it("image mode returns image files only", async () => {
    const ctx = docCtx();
    await handleSearchFiles(
      {
        type: MessageType.SEARCH_FILES,
        query: "",
        requestId: 1,
        mode: "image",
      },
      ctx,
    );
    const [msg] = ctx.sent as any[];
    expect(msg.results.map((r: any) => r.path)).toEqual(["diagram.png"]);
  });

  it("typed query: flat list without groups, and no second findFiles", async () => {
    const ctx = docCtx();
    await handleSearchFiles(
      { type: MessageType.SEARCH_FILES, query: "sib", requestId: 1 },
      ctx,
    );
    await handleSearchFiles(
      { type: MessageType.SEARCH_FILES, query: "index", requestId: 2 },
      ctx,
    );
    const [first, second] = ctx.sent as any[];
    expect(first.results).toEqual([
      { filename: "sibling.md", path: "sibling.md" },
    ]);
    expect(second.results[0].path).toBe("../src/index.ts");
    expect(vscode.workspace.findFiles).toHaveBeenCalledTimes(1);
  });
});

// ── handleGetWorkspaceFiles ──────────────────────────────────────────────────

describe("handleGetWorkspaceFiles", () => {
  it("serves every tab from the cached workspace index without rescanning", async () => {
    (vscode.workspace as any).workspaceFolders = [
      { uri: vscode.Uri.file("/workspace"), name: "ws", index: 0 },
    ];
    jest
      .spyOn(vscode.workspace, "findFiles")
      .mockResolvedValue([
        vscode.Uri.file("/workspace/notes/readme.md") as any,
        vscode.Uri.file("/workspace/src/index.ts") as any,
      ]);

    const makeCtx = (docPath: string) =>
      buildTestContext({
        document: {
          uri: vscode.Uri.file(docPath) as any,
          getText: jest.fn(() => ""),
          languageId: "markdown",
          fileName: docPath,
          lineCount: 1,
          lineAt: jest.fn(),
          positionAt: jest.fn(),
        } as any,
      });

    const first = makeCtx("/workspace/docs/guide.md");
    await handleGetWorkspaceFiles(
      { type: MessageType.GET_WORKSPACE_FILES },
      first,
    );
    const second = makeCtx("/workspace/other.md");
    await handleGetWorkspaceFiles(
      { type: MessageType.GET_WORKSPACE_FILES },
      second,
    );

    expect(vscode.workspace.findFiles).toHaveBeenCalledTimes(1);
    const [firstResult] = first.sent as any[];
    expect(firstResult.type).toBe(MessageType.WORKSPACE_FILES_RESULT);
    expect(firstResult.results).toContainEqual({
      filename: "readme.md",
      path: "../notes/readme.md",
    });
    const [secondResult] = second.sent as any[];
    expect(secondResult.results).toContainEqual({
      filename: "readme.md",
      path: "notes/readme.md",
    });
    (vscode.workspace as any).workspaceFolders = undefined;
  });
});

// ── handleGetMarkdownFiles ───────────────────────────────────────────────────

describe("handleGetMarkdownFiles", () => {
  it("posts MARKDOWN_FILES_RESULT with .md entries", async () => {
    jest.spyOn(vscode.workspace.fs as any, "readDirectory").mockResolvedValue([
      ["notes.md", vscode.FileType.File],
      ["image.png", vscode.FileType.File],
      ["subfolder", vscode.FileType.Directory],
    ] as never);

    const ctx = buildTestContext({
      document: {
        uri: vscode.Uri.file("/workspace/doc.md") as any,
        getText: jest.fn(() => ""),
        languageId: "markdown",
        fileName: "/workspace/doc.md",
        lineCount: 1,
        lineAt: jest.fn(),
        positionAt: jest.fn(),
      } as any,
    });

    await handleGetMarkdownFiles({ type: MessageType.GET_MARKDOWN_FILES }, ctx);

    const [result] = ctx.sent as any[];
    expect(result.type).toBe(MessageType.MARKDOWN_FILES_RESULT);
    expect(result.files).toHaveLength(1);
    expect(result.files[0].name).toBe("notes.md");
  });

  it("posts empty files array when readDirectory throws", async () => {
    jest
      .spyOn(vscode.workspace.fs as any, "readDirectory")
      .mockRejectedValue(new Error("ENOENT"));

    const ctx = buildTestContext({
      document: {
        uri: vscode.Uri.file("/workspace/doc.md") as any,
        getText: jest.fn(() => ""),
        languageId: "markdown",
        fileName: "/workspace/doc.md",
        lineCount: 1,
        lineAt: jest.fn(),
        positionAt: jest.fn(),
      } as any,
    });

    await handleGetMarkdownFiles({ type: MessageType.GET_MARKDOWN_FILES }, ctx);

    const [result] = ctx.sent as any[];
    expect(result.type).toBe(MessageType.MARKDOWN_FILES_RESULT);
    expect(result.files).toEqual([]);
  });
});
