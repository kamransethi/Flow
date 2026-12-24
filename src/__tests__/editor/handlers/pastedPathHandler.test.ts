/**
 * RESOLVE_PASTED_PATHS: pasted "Copy Path" / "Copy Relative Path" text resolves
 * to document-relative links for files only.
 */
import * as vscode from "vscode";
import { ALL_HANDLER_PLUGINS } from "../../../editor/handlers";
import {
  handleResolvePastedPaths,
  plugin,
} from "../../../editor/handlers/pastedPathHandler";
import { MessageType } from "../../../shared/messageTypes";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";

const FILE = vscode.FileType.File;
const DIR = vscode.FileType.Directory;

function mockFileSystem(entries: Record<string, number>): jest.SpyInstance {
  return jest
    .spyOn(vscode.workspace.fs as any, "stat")
    .mockImplementation(async (uri: any) => {
      const type = entries[uri.fsPath];
      if (type === undefined) throw new Error("ENOENT");
      return { type };
    });
}

function mockWorkspace(root = "/workspace"): void {
  const folder = { uri: vscode.Uri.file(root), name: "ws", index: 0 };
  jest
    .spyOn(vscode.workspace, "getWorkspaceFolder")
    .mockReturnValue(folder as any);
  (vscode.workspace as any).workspaceFolders = [folder];
}

function docCtx() {
  return buildTestContext({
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
}

async function resolve(
  paths: unknown,
  ctx = docCtx(),
  requestId: unknown = "r1",
) {
  await handleResolvePastedPaths(
    { type: MessageType.RESOLVE_PASTED_PATHS, requestId, paths } as any,
    ctx,
  );
  return ctx;
}

beforeEach(() => {
  jest.restoreAllMocks();
  (vscode.workspace as any).workspaceFolders = undefined;
});

describe("registration", () => {
  it("registers RESOLVE_PASTED_PATHS and is in the plugin barrel", () => {
    const router = makeRouter();
    plugin.register(router as never, {} as never);
    expect(router.handlers.has(MessageType.RESOLVE_PASTED_PATHS)).toBe(true);
    expect(ALL_HANDLER_PLUGINS).toContain(plugin);
  });
});

describe("handleResolvePastedPaths", () => {
  it("links a workspace-relative path relative to the document", async () => {
    mockWorkspace();
    mockFileSystem({ "/workspace/docs/Report.pdf": FILE });
    const copy = jest.spyOn(vscode.workspace.fs as any, "copy");

    const ctx = await resolve(["docs/Report.pdf"]);

    expect(copy).not.toHaveBeenCalled();
    expect(ctx.sent).toEqual([
      {
        type: MessageType.PASTED_PATHS_RESOLVED,
        requestId: "r1",
        links: [{ relativePath: "../docs/Report.pdf", text: "Report (.pdf)" }],
      },
    ]);
  });

  it("links an absolute path inside the workspace without copying it", async () => {
    mockWorkspace();
    mockFileSystem({ "/workspace/notes/sibling.md": FILE });
    const copy = jest.spyOn(vscode.workspace.fs as any, "copy");

    const ctx = await resolve(["/workspace/notes/sibling.md"]);

    expect(copy).not.toHaveBeenCalled();
    expect((ctx.sent[0] as any).links).toEqual([
      { relativePath: "./sibling.md", text: "Sibling (.md)" },
    ]);
  });

  it("copies an absolute path outside the workspace into the media folder", async () => {
    mockWorkspace();
    mockFileSystem({ "/elsewhere/Spec.docx": FILE });
    const copy = jest
      .spyOn(vscode.workspace.fs as any, "copy")
      .mockResolvedValue(undefined);

    const ctx = await resolve(["/elsewhere/Spec.docx"]);

    expect(copy).toHaveBeenCalledTimes(1);
    const link = (ctx.sent[0] as any).links[0];
    expect(link.relativePath).toMatch(/^\.\/\w+\/Spec\.docx$/);
    expect(link.text).toBe("Spec (.docx)");
  });

  it("falls back to the document folder for a bare file name", async () => {
    mockWorkspace();
    mockFileSystem({ "/workspace/notes/local.md": FILE });

    const ctx = await resolve(["local.md"]);

    expect((ctx.sent[0] as any).links).toEqual([
      { relativePath: "./local.md", text: "Local (.md)" },
    ]);
  });

  it("returns null for directories, images, missing files and non-strings", async () => {
    mockWorkspace();
    mockFileSystem({
      "/workspace/docs": DIR,
      "/workspace/pic.png": FILE,
    });

    const ctx = await resolve(["docs", "pic.png", "missing.md", 42, ""]);

    expect((ctx.sent[0] as any).links).toEqual([null, null, null, null, null]);
  });

  it("answers one entry per path, in order, mixing links and nulls", async () => {
    mockWorkspace();
    mockFileSystem({
      "/workspace/a.md": FILE,
      "/workspace/c.md": FILE,
    });

    const ctx = await resolve(["a.md", "b.md", "c.md"]);

    const links = (ctx.sent[0] as any).links;
    expect(links.map((l: unknown) => l !== null)).toEqual([true, false, true]);
  });

  it("ignores a request without a string requestId or with non-array paths", async () => {
    const noId = await resolve(["a.md"], docCtx(), 5);
    expect(noId.sent).toEqual([]);

    mockWorkspace();
    const badPaths = await resolve("a.md");
    expect((badPaths.sent[0] as any).links).toEqual([]);
  });

  it("caps the number of paths it resolves", async () => {
    mockWorkspace();
    const stat = mockFileSystem({});
    const many = Array.from({ length: 80 }, (_, i) => `f${i}.md`);

    const ctx = await resolve(many);

    expect((ctx.sent[0] as any).links).toHaveLength(50);
    expect(stat.mock.calls.length).toBeLessThanOrEqual(50 * 3);
  });
});
