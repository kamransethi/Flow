/**
 * Spec 173 A2: cached workspace file index. One findFiles scan, kept current
 * by a watcher; queries never rescan.
 */
import * as vscode from "vscode";
import { WorkspaceFileIndex } from "../../services/workspaceFileIndex";

type Handler = (uri: { fsPath: string }) => void;

function setup() {
  const handlers: { create?: Handler; del?: Handler; folders?: () => void } =
    {};
  const watcher = {
    onDidCreate: jest.fn((h: Handler) => {
      handlers.create = h;
      return { dispose: jest.fn() };
    }),
    onDidDelete: jest.fn((h: Handler) => {
      handlers.del = h;
      return { dispose: jest.fn() };
    }),
    onDidChange: jest.fn(() => ({ dispose: jest.fn() })),
    dispose: jest.fn(),
  };
  const ws = vscode.workspace as unknown as Record<string, unknown>;
  ws.workspaceFolders = [
    { uri: { fsPath: "/ws" }, name: "ws", index: 0 },
    { uri: { fsPath: "/other" }, name: "other", index: 1 },
  ];
  (vscode.workspace.createFileSystemWatcher as jest.Mock).mockReturnValue(
    watcher,
  );
  (
    vscode.workspace.onDidChangeWorkspaceFolders as jest.Mock
  ).mockImplementation((h: () => void) => {
    handlers.folders = h;
    return { dispose: jest.fn() };
  });
  (vscode.workspace.findFiles as jest.Mock)
    .mockReset()
    .mockResolvedValue([
      { fsPath: "/ws/a.md" },
      { fsPath: "/ws/docs/b.md" },
      { fsPath: "/other/c.md" },
    ]);
  (vscode.workspace.fs.stat as jest.Mock).mockReset().mockResolvedValue({
    type: vscode.FileType.File,
  });
  return { handlers, watcher };
}

describe("WorkspaceFileIndex", () => {
  it("scans once and encodes second-root paths", async () => {
    setup();
    const index = new WorkspaceFileIndex();
    expect((await index.getFiles()).sort()).toEqual([
      "//other/c.md",
      "a.md",
      "docs/b.md",
    ]);
    await index.getFiles();
    expect(vscode.workspace.findFiles).toHaveBeenCalledTimes(1);
    index.dispose();
  });

  it("adds created and removes deleted files without rescanning", async () => {
    const { handlers } = setup();
    const index = new WorkspaceFileIndex();
    await index.getFiles();
    handlers.create!({ fsPath: "/ws/new.md" });
    await new Promise((r) => setTimeout(r, 0));
    expect(await index.getFiles()).toContain("new.md");
    handlers.del!({ fsPath: "/ws/a.md" });
    expect(await index.getFiles()).not.toContain("a.md");
    handlers.del!({ fsPath: "/ws/docs" });
    expect(await index.getFiles()).not.toContain("docs/b.md");
    expect(vscode.workspace.findFiles).toHaveBeenCalledTimes(1);
    index.dispose();
  });

  it("indexes the files of a created folder", async () => {
    const { handlers } = setup();
    const index = new WorkspaceFileIndex();
    await index.getFiles();
    (vscode.workspace.fs.stat as jest.Mock).mockResolvedValue({
      type: vscode.FileType.Directory,
    });
    (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue({
      uri: { fsPath: "/ws" },
      name: "ws",
    });
    (vscode.workspace.findFiles as jest.Mock).mockResolvedValueOnce([
      { fsPath: "/ws/fresh/x.md" },
    ]);
    handlers.create!({ fsPath: "/ws/fresh" });
    await new Promise((r) => setTimeout(r, 0));
    expect(await index.getFiles()).toContain("fresh/x.md");
    index.dispose();
  });

  it("rescans after the workspace folders change", async () => {
    const { handlers } = setup();
    const index = new WorkspaceFileIndex();
    await index.getFiles();
    handlers.folders!();
    await index.getFiles();
    expect(vscode.workspace.findFiles).toHaveBeenCalledTimes(2);
    index.dispose();
  });

  it("converts index paths to absolute paths and back", () => {
    setup();
    const index = new WorkspaceFileIndex();
    expect(index.toFsPath("docs/b.md")).toBe("/ws/docs/b.md");
    expect(index.toFsPath("//other/c.md")).toBe("/other/c.md");
    expect(index.toFsPath("//nope/c.md")).toBeUndefined();
    expect(index.toIndexPath("/other/c.md")).toBe("//other/c.md");
    expect(index.toIndexPath("/elsewhere/z.md")).toBeUndefined();
  });

  it("dispose releases the watcher", async () => {
    const { watcher } = setup();
    const index = new WorkspaceFileIndex();
    await index.getFiles();
    index.dispose();
    expect(watcher.dispose).toHaveBeenCalled();
  });
});
