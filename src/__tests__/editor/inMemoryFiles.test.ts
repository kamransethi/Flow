/**
 * In-Memory File Support Tests
 *
 * Tests for untitled (unsaved) file support in Markdown Editor.
 * Verifies that untitled files work correctly with and without workspace folders,
 * including image resolution, warning dialogs, and all image operations.
 */

import { MarkdownEditorProvider } from "../../editor/MarkdownEditorProvider";
import * as vscode from "vscode";
import * as pathUtils from "../../editor/utils/pathUtils";
import * as imageHandlers from "../../editor/handlers/imageHandlers";
import * as os from "os";
import { MessageType } from "../../shared/messageTypes";
import { foamIntegration } from "../../features/flow/foamIntegration";
import { pendingImagePlaceholder } from "../../shared/pendingImage";
import type { DocumentSync } from "../../editor/handlers/documentSyncHandler";

type UriLike = { fsPath: string; scheme: string };
type MockTextDocument = {
  getText: jest.Mock<string, []>;
  languageId: string;
  uri: vscode.Uri;
  fileName: string;
};

function getUriFsPath(uri: unknown): string {
  if (typeof uri !== "object" || uri === null) return "";
  const value = (uri as Partial<UriLike>).fsPath;
  return typeof value === "string" ? value : "";
}

function getUriScheme(uri: unknown): string {
  if (typeof uri !== "object" || uri === null) return "file";
  const value = (uri as Partial<UriLike>).scheme;
  return typeof value === "string" ? value : "file";
}

// Mock vscode module
jest.mock("vscode", () => ({
  commands: {
    executeCommand: jest.fn(),
    registerCommand: jest.fn(() => ({ dispose: jest.fn() })),
  },
  window: {
    showInformationMessage: jest.fn(),
    showWarningMessage: jest.fn(),
    showErrorMessage: jest.fn(),
    createOutputChannel: jest.fn(() => ({
      appendLine: jest.fn(),
      show: jest.fn(),
      dispose: jest.fn(),
    })),
  },
  workspace: {
    getWorkspaceFolder: jest.fn(),
    workspaceFolders: undefined,
    getConfiguration: jest.fn(() => ({
      get: jest.fn((_key: string, defaultValue?: unknown) => defaultValue),
      update: jest.fn(),
    })),
    applyEdit: jest.fn(),
    onDidChangeTextDocument: jest.fn(),
    onDidSaveTextDocument: jest.fn(() => ({ dispose: jest.fn() })),
    onDidChangeConfiguration: jest.fn(),
    fs: {
      createDirectory: jest.fn(),
      writeFile: jest.fn(),
      readFile: jest.fn(),
      stat: jest.fn(),
    },
  },
  Uri: {
    file: jest.fn((path: string) => ({ fsPath: path, scheme: "file" })),
    joinPath: jest.fn((base: unknown, ...paths: string[]) => {
      const basePath = getUriFsPath(base);
      const joined = [basePath, ...paths].filter(Boolean).join("/");
      return { fsPath: joined, scheme: getUriScheme(base) };
    }),
  },
  TreeItem: class TreeItem {
    public iconPath:
      | vscode.Uri
      | { light: vscode.Uri; dark: vscode.Uri }
      | vscode.ThemeIcon
      | undefined;
    public description?: string;
    public command?: vscode.Command;
    public contextValue?: string;
    constructor(
      public label: string | vscode.TreeItemLabel,
      public collapsibleState?: vscode.TreeItemCollapsibleState,
    ) {}
  },
  TreeItemCollapsibleState: {
    None: 0,
    Collapsed: 1,
    Expanded: 2,
  },
  ThemeIcon: class ThemeIcon {
    constructor(
      public id: string,
      public color?: vscode.ThemeColor,
    ) {}
  },
  ThemeColor: class ThemeColor {
    constructor(public id: string) {}
  },
  EventEmitter: class EventEmitter<T> {
    public event = jest.fn();
    fire = jest.fn((_data?: T) => {});
    dispose = jest.fn();
  },
  ViewColumn: {
    Beside: 2,
  },
  Range: jest.fn(),
  Position: jest.fn(),
  WorkspaceEdit: jest.fn(),
  ConfigurationTarget: {
    Global: 1,
  },
}));

function createMockTextDocument(
  content: string,
  languageId = "markdown",
): MockTextDocument {
  return {
    getText: jest.fn(() => content),
    languageId,
    uri: {
      scheme: "file",
      fsPath: "/test/document.md",
      toString: () => "file:/test/document.md",
    } as unknown as vscode.Uri,
    fileName: "/test/document.md",
  };
}

describe("MarkdownEditorProvider - In-Memory File Support", () => {
  let provider: MarkdownEditorProvider;
  let mockContext: vscode.ExtensionContext;
  let mockWebview: {
    postMessage: jest.Mock;
    asWebviewUri: jest.Mock;
    onDidReceiveMessage: jest.Mock;
    options: Record<string, unknown>;
  };

  const getProviderInternals = () =>
    provider as unknown as {
      resolveCustomTextEditor: (
        doc: vscode.TextDocument,
        panel: vscode.WebviewPanel,
        token: vscode.CancellationToken,
      ) => Promise<void>;
    };

  /** Match the provider's getConfig: reads from mocked vscode.workspace.getConfiguration(). */
  const mockGetConfig = <T>(key: string, defaultValue: T): T => {
    return (
      vscode.workspace.getConfiguration().get<T>(`flow.${key}`, defaultValue) ??
      defaultValue
    );
  };

  /** Build a HandlerContext for calling extracted image handlers. */
  const makeCtx = (doc: vscode.TextDocument) => ({
    document: doc,
    webview: mockWebview as unknown as vscode.Webview,
    getConfig: mockGetConfig,
    createLlmProvider: jest.fn() as any,
  });

  beforeEach(() => {
    jest.restoreAllMocks();
    mockContext = {
      extensionUri: { fsPath: "/extension" } as vscode.Uri,
      subscriptions: [],
    } as unknown as vscode.ExtensionContext;

    mockWebview = {
      postMessage: jest.fn(),
      asWebviewUri: jest.fn((uri: unknown) => ({
        toString: () => `vscode-webview://${getUriFsPath(uri)}`,
      })),
      onDidReceiveMessage: jest.fn(() => ({ dispose: jest.fn() })),
      options: {},
    };

    provider = new MarkdownEditorProvider(mockContext);
  });

  describe("getDocumentDirectory", () => {
    it("should return document directory for file scheme", () => {
      const document = createMockTextDocument("content");
      document.uri = {
        scheme: "file",
        fsPath: "/workspace/test.md",
      } as unknown as vscode.Uri;
      const docDir = pathUtils.getDocumentDirectory(
        document as unknown as vscode.TextDocument,
      );
      expect(docDir).toBe("/workspace");
    });

    it("should return workspace folder for untitled file in workspace", () => {
      const document = createMockTextDocument("content");
      document.uri = {
        scheme: "untitled",
        toString: () => "untitled:Untitled-1",
      } as unknown as vscode.Uri;
      (vscode.workspace.workspaceFolders as unknown as
        vscode.WorkspaceFolder[] | undefined) = [
        {
          uri: { fsPath: "/workspace" } as vscode.Uri,
        } as vscode.WorkspaceFolder,
      ];
      (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue(null);

      const docDir = pathUtils.getDocumentDirectory(
        document as unknown as vscode.TextDocument,
      );
      expect(docDir).toBe("/workspace");
    });

    it("should return null for untitled file without workspace", () => {
      const document = createMockTextDocument("content");
      document.uri = {
        scheme: "untitled",
        toString: () => "untitled:Untitled-1",
      } as unknown as vscode.Uri;
      (vscode.workspace.workspaceFolders as unknown as
        vscode.WorkspaceFolder[] | undefined) = undefined;
      (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue(null);

      const docDir = pathUtils.getDocumentDirectory(
        document as unknown as vscode.TextDocument,
      );
      expect(docDir).toBeNull();
    });

    it("should prioritize workspaceFolders over getWorkspaceFolder for untitled files", () => {
      const document = createMockTextDocument("content");
      document.uri = {
        scheme: "untitled",
        toString: () => "untitled:Untitled-1",
      } as unknown as vscode.Uri;
      (vscode.workspace.workspaceFolders as unknown as
        vscode.WorkspaceFolder[] | undefined) = [
        {
          uri: { fsPath: "/workspace" } as vscode.Uri,
        } as vscode.WorkspaceFolder,
      ];
      (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue({
        uri: { fsPath: "/wrong-workspace" },
      });

      const docDir = pathUtils.getDocumentDirectory(
        document as unknown as vscode.TextDocument,
      );
      // Should use workspaceFolders[0], not getWorkspaceFolder result
      expect(docDir).toBe("/workspace");
    });
  });

  describe("getImageBasePath", () => {
    it("should return document directory for file scheme", () => {
      const document = createMockTextDocument("content");
      document.uri = {
        scheme: "file",
        fsPath: "/workspace/test.md",
      } as unknown as vscode.Uri;
      const basePath = pathUtils.getImageBasePath(
        document as unknown as vscode.TextDocument,
      );
      expect(basePath).toBe("/workspace");
    });

    it("should return workspace folder for untitled file in workspace", () => {
      const document = createMockTextDocument("content");
      document.uri = {
        scheme: "untitled",
        toString: () => "untitled:Untitled-1",
      } as unknown as vscode.Uri;
      (vscode.workspace.workspaceFolders as unknown as
        vscode.WorkspaceFolder[] | undefined) = [
        {
          uri: { fsPath: "/workspace" } as vscode.Uri,
        } as vscode.WorkspaceFolder,
      ];
      (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue(null);

      const basePath = pathUtils.getImageBasePath(
        document as unknown as vscode.TextDocument,
      );
      expect(basePath).toBe("/workspace");
    });

    it("should return home directory for untitled file without workspace", () => {
      const document = createMockTextDocument("content");
      document.uri = {
        scheme: "untitled",
        toString: () => "untitled:Untitled-1",
      } as unknown as vscode.Uri;
      (vscode.workspace.workspaceFolders as unknown as
        vscode.WorkspaceFolder[] | undefined) = undefined;
      (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue(null);

      const basePath = pathUtils.getImageBasePath(
        document as unknown as vscode.TextDocument,
      );
      expect(basePath).toBe(os.homedir());
    });
  });

  describe("resolveCustomTextEditor - localResourceRoots", () => {
    it("should include workspace folder for untitled file in workspace", async () => {
      const document = createMockTextDocument("content");
      document.uri = {
        scheme: "untitled",
        toString: () => "untitled:Untitled-1",
      } as unknown as vscode.Uri;
      const webviewPanel = {
        webview: mockWebview as unknown as vscode.Webview,
        onDidChangeViewState: jest.fn(),
        onDidDispose: jest.fn(),
      } as unknown as vscode.WebviewPanel;

      (vscode.workspace.workspaceFolders as unknown as
        vscode.WorkspaceFolder[] | undefined) = [
        {
          uri: { fsPath: "/workspace" } as vscode.Uri,
        } as vscode.WorkspaceFolder,
      ];
      (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue(null);

      await getProviderInternals().resolveCustomTextEditor(
        document as unknown as vscode.TextDocument,
        webviewPanel,
        {} as unknown as vscode.CancellationToken,
      );

      expect(webviewPanel.webview.options.localResourceRoots).toContainEqual(
        expect.objectContaining({ fsPath: "/workspace" }),
      );
    });

    it("should include home directory for untitled file without workspace", async () => {
      const document = createMockTextDocument("content");
      document.uri = {
        scheme: "untitled",
        toString: () => "untitled:Untitled-1",
      } as unknown as vscode.Uri;
      const webviewPanel = {
        webview: mockWebview as unknown as vscode.Webview,
        onDidChangeViewState: jest.fn(),
        onDidDispose: jest.fn(),
      } as unknown as vscode.WebviewPanel;

      (vscode.workspace.workspaceFolders as unknown as
        vscode.WorkspaceFolder[] | undefined) = undefined;
      (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue(null);

      await getProviderInternals().resolveCustomTextEditor(
        document as unknown as vscode.TextDocument,
        webviewPanel,
        {} as unknown as vscode.CancellationToken,
      );

      const tmpDir = os.tmpdir();
      expect(webviewPanel.webview.options.localResourceRoots).toContainEqual(
        expect.objectContaining({ fsPath: tmpDir }),
      );
    });

    it("should show warning dialog for untitled file without workspace", async () => {
      const document = createMockTextDocument("content");
      document.uri = {
        scheme: "untitled",
        toString: () => "untitled:Untitled-1",
      } as unknown as vscode.Uri;
      const webviewPanel = {
        webview: mockWebview as unknown as vscode.Webview,
        onDidChangeViewState: jest.fn(),
        onDidDispose: jest.fn(),
      } as unknown as vscode.WebviewPanel;

      (vscode.workspace.workspaceFolders as unknown as
        vscode.WorkspaceFolder[] | undefined) = undefined;
      (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue(null);

      await getProviderInternals().resolveCustomTextEditor(
        document as unknown as vscode.TextDocument,
        webviewPanel,
        {} as unknown as vscode.CancellationToken,
      );

      expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
        expect.stringContaining("You are working without a workspace"),
      );
    });

    it("should not show warning dialog for untitled file with workspace", async () => {
      const document = createMockTextDocument("content");
      document.uri = {
        scheme: "untitled",
        toString: () => "untitled:Untitled-1",
      } as unknown as vscode.Uri;
      const webviewPanel = {
        webview: mockWebview as unknown as vscode.Webview,
        onDidChangeViewState: jest.fn(),
        onDidDispose: jest.fn(),
      } as unknown as vscode.WebviewPanel;

      (vscode.workspace.workspaceFolders as unknown as
        vscode.WorkspaceFolder[] | undefined) = [
        {
          uri: { fsPath: "/workspace" } as vscode.Uri,
        } as vscode.WorkspaceFolder,
      ];
      (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue(null);

      await getProviderInternals().resolveCustomTextEditor(
        document as unknown as vscode.TextDocument,
        webviewPanel,
        {} as unknown as vscode.CancellationToken,
      );

      expect(vscode.window.showInformationMessage).not.toHaveBeenCalled();
    });
  });

  describe("NOTE_INDEX resync on visibility change (bug fix)", () => {
    // Bug: foamIntegration.onDidChange only posts NOTE_INDEX to the webview
    // when webviewPanel.visible is already true at the moment the wikilink
    // index changes (e.g. another tab renamed a file). If this panel was
    // hidden when that happened, the update was silently dropped and the
    // panel's cached note list stayed stale even after the tab became
    // visible again — onDidChangeViewState only tracked active-panel state,
    // it never re-pushed the index. Fix: resync on the hidden→visible edge.
    function makeVisibilityTrackingPanel(initialVisible: boolean): {
      panel: vscode.WebviewPanel;
      setVisible: (visible: boolean) => void;
      fireViewStateChanged: () => void;
    } {
      let visible = initialVisible;
      let viewStateCallback: (() => void) | undefined;
      const panel = {
        webview: mockWebview as unknown as vscode.Webview,
        onDidChangeViewState: jest.fn((cb: () => void) => {
          viewStateCallback = cb;
          return { dispose: jest.fn() };
        }),
        onDidDispose: jest.fn(),
        active: false,
        get visible() {
          return visible;
        },
      } as unknown as vscode.WebviewPanel;
      return {
        panel,
        setVisible: (v: boolean) => {
          visible = v;
        },
        fireViewStateChanged: () => viewStateCallback?.(),
      };
    }

    it("pushes a fresh NOTE_INDEX on hidden to visible only when the index changed while hidden", async () => {
      let indexChanged: (() => void) | undefined;
      jest
        .spyOn(foamIntegration, "onDidChange")
        .mockImplementation((cb: () => void) => {
          indexChanged = cb;
          return { dispose: jest.fn() };
        });
      const document = createMockTextDocument("content");
      const { panel, setVisible, fireViewStateChanged } =
        makeVisibilityTrackingPanel(true);

      (vscode.workspace.workspaceFolders as unknown as
        vscode.WorkspaceFolder[] | undefined) = [
        {
          uri: { fsPath: "/workspace" } as vscode.Uri,
        } as vscode.WorkspaceFolder,
      ];
      (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue(null);

      await getProviderInternals().resolveCustomTextEditor(
        document as unknown as vscode.TextDocument,
        panel,
        {} as unknown as vscode.CancellationToken,
      );

      // Simulate the tab being hidden, then shown again
      setVisible(false);
      fireViewStateChanged();
      mockWebview.postMessage.mockClear();

      // Unchanged index: re-showing the tab sends nothing
      setVisible(true);
      fireViewStateChanged();
      expect(mockWebview.postMessage).not.toHaveBeenCalledWith(
        expect.objectContaining({ type: MessageType.NOTE_INDEX }),
      );

      // Index changed while hidden: re-showing the tab catches up
      setVisible(false);
      fireViewStateChanged();
      indexChanged?.();
      setVisible(true);
      fireViewStateChanged();
      expect(mockWebview.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: MessageType.NOTE_INDEX }),
      );
    });

    it("does not push NOTE_INDEX on a view-state change that isn't a hidden→visible transition", async () => {
      const document = createMockTextDocument("content");
      const { panel, fireViewStateChanged } = makeVisibilityTrackingPanel(true);

      (vscode.workspace.workspaceFolders as unknown as
        vscode.WorkspaceFolder[] | undefined) = [
        {
          uri: { fsPath: "/workspace" } as vscode.Uri,
        } as vscode.WorkspaceFolder,
      ];
      (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue(null);

      await getProviderInternals().resolveCustomTextEditor(
        document as unknown as vscode.TextDocument,
        panel,
        {} as unknown as vscode.CancellationToken,
      );

      mockWebview.postMessage.mockClear();

      // Still visible — e.g. only focus/active changed, not a hidden→visible edge
      fireViewStateChanged();

      expect(mockWebview.postMessage).not.toHaveBeenCalledWith(
        expect.objectContaining({ type: MessageType.NOTE_INDEX }),
      );
    });
  });

  describe("handleResolveImageUri", () => {
    it("should resolve relative image path using workspace folder for untitled file in workspace", () => {
      const document = createMockTextDocument("content");
      document.uri = {
        scheme: "untitled",
        toString: () => "untitled:Untitled-1",
      } as unknown as vscode.Uri;
      (vscode.workspace.workspaceFolders as unknown as
        vscode.WorkspaceFolder[] | undefined) = [
        {
          uri: { fsPath: "/workspace" } as vscode.Uri,
        } as vscode.WorkspaceFolder,
      ];
      (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue(null);

      const message = {
        type: "resolveImageUri",
        relativePath: "./images/test.jpg",
        requestId: "test-123",
      };

      imageHandlers.handleResolveImageUri(
        message,
        makeCtx(document as unknown as vscode.TextDocument),
      );

      expect(mockWebview.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "imageUriResolved",
          requestId: "test-123",
          webviewUri: expect.stringContaining("vscode-webview://"),
        }),
      );
    });

    it("should resolve relative image path using home directory for untitled file without workspace", () => {
      const document = createMockTextDocument("content");
      document.uri = {
        scheme: "untitled",
        toString: () => "untitled:Untitled-1",
      } as unknown as vscode.Uri;
      (vscode.workspace.workspaceFolders as unknown as
        vscode.WorkspaceFolder[] | undefined) = undefined;
      (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue(null);

      const message = {
        type: "resolveImageUri",
        relativePath: "./images/test.jpg",
        requestId: "test-123",
      };

      imageHandlers.handleResolveImageUri(
        message,
        makeCtx(document as unknown as vscode.TextDocument),
      );

      expect(mockWebview.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "imageUriResolved",
          requestId: "test-123",
        }),
      );
    });

    it("should handle error when no base path available", () => {
      const document = createMockTextDocument("content");
      document.uri = {
        scheme: "untitled",
        toString: () => "untitled:Untitled-1",
      } as unknown as vscode.Uri;
      // Mock getImageBasePath to return null
      jest.spyOn(pathUtils, "getImageBasePath").mockReturnValue(null);

      const message = {
        type: "resolveImageUri",
        relativePath: "./images/test.jpg",
        requestId: "test-123",
      };

      imageHandlers.handleResolveImageUri(
        message,
        makeCtx(document as unknown as vscode.TextDocument),
      );

      expect(mockWebview.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "imageUriResolved",
          requestId: "test-123",
          webviewUri: "",
          error: "Cannot resolve image path: no base directory available",
        }),
      );
    });
  });

  describe("handleSaveImage", () => {
    it("should save image relative to the document folder when imagePathBase=relativeToDocument", async () => {
      const document = createMockTextDocument("content");
      document.uri = {
        scheme: "file",
        fsPath: "/workspace/docs/document.md",
        toString: () => "file:/workspace/docs/document.md",
      } as unknown as vscode.Uri;

      (vscode.workspace.workspaceFolders as unknown as
        vscode.WorkspaceFolder[] | undefined) = [
        {
          uri: { fsPath: "/workspace" } as vscode.Uri,
        } as vscode.WorkspaceFolder,
      ];
      (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue({
        uri: { fsPath: "/workspace" },
      });
      (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
        get: jest.fn((key: string, defaultValue?: unknown) => {
          if (key === "flow.mediaPathBase") return "relativeToDocument";
          return defaultValue;
        }),
        update: jest.fn(),
      });

      (vscode.workspace.fs.createDirectory as jest.Mock).mockResolvedValue(
        undefined,
      );
      (vscode.workspace.fs.stat as jest.Mock).mockRejectedValue(
        new Error("ENOENT"),
      );
      (vscode.workspace.fs.writeFile as jest.Mock).mockResolvedValue(undefined);

      const message = {
        type: "saveImage",
        placeholderId: "placeholder-1",
        name: "test.jpg",
        data: [1, 2, 3],
        targetFolder: "images",
      };

      await imageHandlers.handleSaveImage(
        message,
        makeCtx(document as unknown as vscode.TextDocument),
      );

      expect(vscode.workspace.fs.createDirectory).toHaveBeenCalledWith(
        expect.objectContaining({
          fsPath: expect.stringMatching(
            /([A-Za-z]:)?[/\\]workspace[/\\]docs[/\\]images/,
          ),
        }),
      );
      expect(mockWebview.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "imageSaved",
          newSrc: "./images/test.jpg",
        }),
      );
    });

    it("should save image under workspace folder when imagePathBase=workspaceFolder and return a relative markdown link", async () => {
      const document = createMockTextDocument("content");
      document.uri = {
        scheme: "file",
        fsPath: "/workspace/docs/document.md",
        toString: () => "file:/workspace/docs/document.md",
      } as unknown as vscode.Uri;

      (vscode.workspace.workspaceFolders as unknown as
        vscode.WorkspaceFolder[] | undefined) = [
        {
          uri: { fsPath: "/workspace" } as vscode.Uri,
        } as vscode.WorkspaceFolder,
      ];
      (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue({
        uri: { fsPath: "/workspace" },
      });
      (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
        get: jest.fn((key: string, defaultValue?: unknown) => {
          if (key === "flow.mediaPathBase") return "workspaceFolder";
          return defaultValue;
        }),
        update: jest.fn(),
      });

      (vscode.workspace.fs.createDirectory as jest.Mock).mockResolvedValue(
        undefined,
      );
      (vscode.workspace.fs.stat as jest.Mock).mockRejectedValue(
        new Error("ENOENT"),
      );
      (vscode.workspace.fs.writeFile as jest.Mock).mockResolvedValue(undefined);

      const message = {
        type: "saveImage",
        placeholderId: "placeholder-1",
        name: "test.jpg",
        data: [1, 2, 3],
        targetFolder: "images",
      };

      await imageHandlers.handleSaveImage(
        message,
        makeCtx(document as unknown as vscode.TextDocument),
      );

      expect(vscode.workspace.fs.createDirectory).toHaveBeenCalledWith(
        expect.objectContaining({
          fsPath: expect.stringMatching(
            /([A-Za-z]:)?[/\\]workspace[/\\]images/,
          ),
        }),
      );
      expect(mockWebview.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "imageSaved",
          newSrc: "../images/test.jpg",
        }),
      );
    });

    it("should save image to workspace folder for untitled file in workspace", async () => {
      const document = createMockTextDocument("content");
      document.uri = {
        scheme: "untitled",
        toString: () => "untitled:Untitled-1",
      } as unknown as vscode.Uri;
      (vscode.workspace.workspaceFolders as unknown as
        vscode.WorkspaceFolder[] | undefined) = [
        {
          uri: { fsPath: "/workspace" } as vscode.Uri,
        } as vscode.WorkspaceFolder,
      ];
      (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue(null);
      (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
        get: jest.fn((key: string, defaultValue?: unknown) => {
          if (key === "flow.mediaPathBase") return "workspaceFolder";
          return defaultValue;
        }),
        update: jest.fn(),
      });
      (vscode.workspace.fs.createDirectory as jest.Mock).mockResolvedValue(
        undefined,
      );
      (vscode.workspace.fs.stat as jest.Mock).mockRejectedValue(
        new Error("ENOENT"),
      );
      (vscode.workspace.fs.writeFile as jest.Mock).mockResolvedValue(undefined);

      const message = {
        type: "saveImage",
        placeholderId: "placeholder-1",
        name: "test.jpg",
        data: [1, 2, 3],
        targetFolder: "images",
      };

      await imageHandlers.handleSaveImage(
        message,
        makeCtx(document as unknown as vscode.TextDocument),
      );

      expect(vscode.workspace.fs.createDirectory).toHaveBeenCalledWith(
        expect.objectContaining({
          fsPath: expect.stringMatching(
            /([A-Za-z]:)?[/\\]workspace[/\\]images/,
          ),
        }),
      );
      expect(mockWebview.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "imageSaved",
          newSrc: "./images/test.jpg",
        }),
      );
    });

    it("should avoid overwriting an existing image by suffixing the filename", async () => {
      const document = createMockTextDocument("content");
      document.uri = {
        scheme: "untitled",
        toString: () => "untitled:Untitled-1",
      } as unknown as vscode.Uri;
      (vscode.workspace.workspaceFolders as unknown as
        vscode.WorkspaceFolder[] | undefined) = [
        {
          uri: { fsPath: "/workspace" } as vscode.Uri,
        } as vscode.WorkspaceFolder,
      ];
      (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue(null);
      (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
        get: jest.fn((key: string, defaultValue?: unknown) => {
          if (key === "flow.mediaPathBase") return "workspaceFolder";
          return defaultValue;
        }),
        update: jest.fn(),
      });
      (vscode.workspace.fs.createDirectory as jest.Mock).mockResolvedValue(
        undefined,
      );
      (vscode.workspace.fs.writeFile as jest.Mock).mockResolvedValue(undefined);
      (vscode.workspace.fs.stat as jest.Mock).mockImplementation(
        (uri: unknown) => {
          const fsPath = getUriFsPath(uri);
          // Normalize path for cross-platform comparison (remove drive letter, normalize separators)
          const normalizedPath = fsPath
            .replace(/\\/g, "/")
            .replace(/^[A-Za-z]:/, "");
          if (
            normalizedPath === "/workspace/images/test.jpg" ||
            normalizedPath.endsWith("/workspace/images/test.jpg")
          ) {
            return Promise.resolve({} as unknown as vscode.FileStat);
          }
          if (
            normalizedPath === "/workspace/images/test-2.jpg" ||
            normalizedPath.endsWith("/workspace/images/test-2.jpg")
          ) {
            return Promise.reject(new Error("ENOENT"));
          }
          return Promise.reject(new Error(`Unexpected path: ${fsPath}`));
        },
      );

      const message = {
        type: "saveImage",
        placeholderId: "placeholder-1",
        name: "test.jpg",
        data: [1, 2, 3],
        targetFolder: "images",
      };

      await imageHandlers.handleSaveImage(
        message,
        makeCtx(document as unknown as vscode.TextDocument),
      );

      expect(vscode.workspace.fs.writeFile).toHaveBeenCalledWith(
        expect.objectContaining({
          fsPath: expect.stringMatching(
            /([A-Za-z]:)?[/\\]workspace[/\\]images[/\\]test-2\.jpg$/,
          ),
        }),
        expect.any(Uint8Array),
      );
      expect(mockWebview.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "imageSaved",
          newSrc: "./images/test-2.jpg",
        }),
      );
    });

    it("should save image to home directory for untitled file without workspace", async () => {
      const document = createMockTextDocument("content");
      document.uri = {
        scheme: "untitled",
        toString: () => "untitled:Untitled-1",
      } as unknown as vscode.Uri;
      (vscode.workspace.workspaceFolders as unknown as
        vscode.WorkspaceFolder[] | undefined) = undefined;
      (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue(null);
      (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
        get: jest.fn((key: string, defaultValue?: unknown) => {
          if (key === "flow.mediaPathBase") return "workspaceFolder";
          return defaultValue;
        }),
        update: jest.fn(),
      });
      (vscode.workspace.fs.createDirectory as jest.Mock).mockResolvedValue(
        undefined,
      );
      (vscode.workspace.fs.stat as jest.Mock).mockRejectedValue(
        new Error("ENOENT"),
      );
      (vscode.workspace.fs.writeFile as jest.Mock).mockResolvedValue(undefined);

      const message = {
        type: "saveImage",
        placeholderId: "placeholder-1",
        name: "test.jpg",
        data: [1, 2, 3],
        targetFolder: "images",
      };

      await imageHandlers.handleSaveImage(
        message,
        makeCtx(document as unknown as vscode.TextDocument),
      );

      const homeDir = os.homedir();
      expect(vscode.workspace.fs.createDirectory).toHaveBeenCalledWith(
        expect.objectContaining({ fsPath: expect.stringContaining(homeDir) }),
      );
    });

    it("Bug 2 regression: mediaPathBase in message overrides VS Code config sameNameFolder", async () => {
      // Bug: user selects 'Relative to document folder' in dialog but image was
      // still saved to the same-name folder because handleSaveImage always read
      // the mediaPathBase from VS Code config, ignoring the dialog's choice.
      const document = createMockTextDocument("content");
      document.uri = {
        scheme: "file",
        fsPath: "/workspace/docs/document.md",
        toString: () => "file:/workspace/docs/document.md",
      } as unknown as vscode.Uri;

      (vscode.workspace.workspaceFolders as unknown as
        vscode.WorkspaceFolder[] | undefined) = [
        {
          uri: { fsPath: "/workspace" } as vscode.Uri,
        } as vscode.WorkspaceFolder,
      ];
      (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue({
        uri: { fsPath: "/workspace" },
      });
      // VS Code config says sameNameFolder — but message overrides it
      (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
        get: jest.fn((key: string, defaultValue?: unknown) => {
          if (key === "flow.mediaPathBase") return "sameNameFolder";
          return defaultValue;
        }),
        update: jest.fn(),
      });

      (vscode.workspace.fs.createDirectory as jest.Mock).mockResolvedValue(
        undefined,
      );
      (vscode.workspace.fs.stat as jest.Mock).mockRejectedValue(
        new Error("ENOENT"),
      );
      (vscode.workspace.fs.writeFile as jest.Mock).mockResolvedValue(undefined);

      const message = {
        type: "saveImage",
        placeholderId: "placeholder-bug2",
        name: "test.jpg",
        data: [1, 2, 3],
        targetFolder: "media",
        // User chose this in the dialog — must override VS Code config
        mediaPathBase: "relativeToDocument",
      };

      await imageHandlers.handleSaveImage(
        message,
        makeCtx(document as unknown as vscode.TextDocument),
      );

      // Should save to /workspace/docs/media (relativeToDocument + subfolder "media")
      // NOT to /workspace/docs/document/  (sameNameFolder)
      expect(vscode.workspace.fs.createDirectory).toHaveBeenCalledWith(
        expect.objectContaining({
          fsPath: expect.stringMatching(/[/\\]workspace[/\\]docs[/\\]media$/),
        }),
      );
      expect(mockWebview.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "imageSaved",
          newSrc: "./media/test.jpg",
        }),
      );
    });

    it("should show error when no base path available", async () => {
      const document = createMockTextDocument("content");
      document.uri = {
        scheme: "untitled",
        toString: () => "untitled:Untitled-1",
      } as unknown as vscode.Uri;
      jest.spyOn(pathUtils, "resolveMediaTargetFolder").mockReturnValue(null);

      const message = {
        type: "saveImage",
        placeholderId: "placeholder-1",
        name: "test.jpg",
        data: [1, 2, 3],
      };

      await imageHandlers.handleSaveImage(
        message,
        makeCtx(document as unknown as vscode.TextDocument),
      );

      expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
        expect.stringContaining("Cannot save image"),
      );
      expect(mockWebview.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "imageError",
          error: expect.stringContaining("no base directory"),
        }),
      );
    });

    it("replaces a hidden-tab pending-image placeholder with the saved path", async () => {
      const token = pendingImagePlaceholder("img-hidden-1");
      const document = createMockTextDocument(
        `# Note\n\n![pasted](${token})\n`,
      );
      document.uri = {
        scheme: "file",
        fsPath: "/workspace/docs/document.md",
        toString: () => "file:/workspace/docs/document.md",
      } as unknown as vscode.Uri;
      (vscode.workspace.workspaceFolders as unknown as
        vscode.WorkspaceFolder[] | undefined) = [
        {
          uri: { fsPath: "/workspace" } as vscode.Uri,
        } as vscode.WorkspaceFolder,
      ];
      (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue({
        uri: { fsPath: "/workspace" },
      });
      (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
        get: jest.fn((key: string, defaultValue?: unknown) => {
          if (key === "flow.mediaPathBase") return "relativeToDocument";
          return defaultValue;
        }),
        update: jest.fn(),
      });
      (vscode.workspace.fs.createDirectory as jest.Mock).mockResolvedValue(
        undefined,
      );
      (vscode.workspace.fs.stat as jest.Mock).mockRejectedValue(
        new Error("ENOENT"),
      );
      (vscode.workspace.fs.writeFile as jest.Mock).mockResolvedValue(undefined);
      const applyEdit = jest.fn(
        async (_content: string, _document: unknown) => true,
      );
      const recordPendingImageResult = jest.fn();
      const updateWebview = jest.fn(async () => undefined);
      const sync = {
        enqueueEdit: jest.fn(async (_uri: string, fn: () => Promise<void>) => {
          await fn();
        }),
        applyEdit,
        recordPendingImageResult,
        updateWebview,
      } as unknown as DocumentSync;
      const message = {
        type: "saveImage",
        placeholderId: "img-hidden-1",
        name: "test.jpg",
        data: [1, 2, 3],
        targetFolder: "images",
      };
      await imageHandlers.handleSaveImage(
        message,
        makeCtx(document as unknown as vscode.TextDocument),
        sync,
      );
      expect(sync.enqueueEdit).toHaveBeenCalledTimes(1);
      expect(recordPendingImageResult).toHaveBeenCalledWith(
        "img-hidden-1",
        "./images/test.jpg",
      );
      expect(applyEdit).toHaveBeenCalledWith(
        expect.not.stringContaining(token),
        document,
      );
      expect(String(applyEdit.mock.calls[0][0])).toContain("./images/test.jpg");
      expect(updateWebview).toHaveBeenCalledWith(document, mockWebview, true);
    });

    it("removes a persisted placeholder when the upload fails", async () => {
      const token = pendingImagePlaceholder("img-failed-1");
      const document = createMockTextDocument(
        `# Note\n\n![pasted](${token})\n`,
      );
      document.uri = {
        scheme: "file",
        fsPath: "/workspace/docs/document.md",
        toString: () => "file:/workspace/docs/document.md",
      } as unknown as vscode.Uri;
      (vscode.workspace.workspaceFolders as unknown as
        vscode.WorkspaceFolder[] | undefined) = [
        {
          uri: { fsPath: "/workspace" } as vscode.Uri,
        } as vscode.WorkspaceFolder,
      ];
      (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue({
        uri: { fsPath: "/workspace" },
      });
      (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
        get: jest.fn((key: string, defaultValue?: unknown) => {
          if (key === "flow.mediaPathBase") return "relativeToDocument";
          return defaultValue;
        }),
        update: jest.fn(),
      });
      (vscode.workspace.fs.createDirectory as jest.Mock).mockResolvedValue(
        undefined,
      );
      (vscode.workspace.fs.stat as jest.Mock).mockRejectedValue(
        new Error("ENOENT"),
      );
      (vscode.workspace.fs.writeFile as jest.Mock).mockRejectedValue(
        new Error("disk full"),
      );
      const applyEdit = jest.fn(
        async (_content: string, _document: unknown) => true,
      );
      const recordPendingImageResult = jest.fn();
      const updateWebview = jest.fn(async () => undefined);
      const sync = {
        enqueueEdit: jest.fn(async (_uri: string, fn: () => Promise<void>) => {
          await fn();
        }),
        applyEdit,
        recordPendingImageResult,
        updateWebview,
      } as unknown as DocumentSync;
      await imageHandlers.handleSaveImage(
        {
          type: "saveImage",
          placeholderId: "img-failed-1",
          name: "test.jpg",
          data: [1, 2, 3],
          targetFolder: "images",
        },
        makeCtx(document as unknown as vscode.TextDocument),
        sync,
      );
      expect(recordPendingImageResult).toHaveBeenCalledWith(
        "img-failed-1",
        null,
      );
      expect(String(applyEdit.mock.calls[0][0])).not.toContain(token);
      expect(updateWebview).toHaveBeenCalledWith(document, mockWebview, true);
    });
  });

  describe("handleCopyLocalImageToWorkspace", () => {
    it("should copy image under workspace folder when imagePathBase=workspaceFolder and return a relative markdown link", async () => {
      const document = createMockTextDocument("content");
      document.uri = {
        scheme: "file",
        fsPath: "/workspace/docs/document.md",
        toString: () => "file:/workspace/docs/document.md",
      } as unknown as vscode.Uri;

      (vscode.workspace.workspaceFolders as unknown as
        vscode.WorkspaceFolder[] | undefined) = [
        {
          uri: { fsPath: "/workspace" } as vscode.Uri,
        } as vscode.WorkspaceFolder,
      ];
      (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue({
        uri: { fsPath: "/workspace" },
      });
      (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
        get: jest.fn((key: string, defaultValue?: unknown) => {
          if (key === "flow.mediaPathBase") return "workspaceFolder";
          return defaultValue;
        }),
        update: jest.fn(),
      });

      (vscode.workspace.fs.readFile as jest.Mock).mockResolvedValue(
        new Uint8Array([1, 2, 3]),
      );
      (vscode.workspace.fs.createDirectory as jest.Mock).mockResolvedValue(
        undefined,
      );
      (vscode.workspace.fs.stat as jest.Mock).mockRejectedValue(
        new Error("ENOENT"),
      );
      (vscode.workspace.fs.writeFile as jest.Mock).mockResolvedValue(undefined);

      const message = {
        type: "copyLocalImageToWorkspace",
        absolutePath: "/external/pic.png",
        placeholderId: "placeholder-1",
        targetFolder: "images",
      };

      await imageHandlers.handleCopyLocalImageToWorkspace(
        message,
        makeCtx(document as unknown as vscode.TextDocument),
      );

      expect(vscode.workspace.fs.createDirectory).toHaveBeenCalledWith(
        expect.objectContaining({
          fsPath: expect.stringMatching(
            /([A-Za-z]:)?[/\\]workspace[/\\]images/,
          ),
        }),
      );
      expect(vscode.workspace.fs.writeFile).toHaveBeenCalledWith(
        expect.objectContaining({
          fsPath: expect.stringMatching(
            /[/\\]workspace[/\\]images[/\\]pic\.png$/,
          ),
        }),
        expect.any(Uint8Array),
      );
      expect(mockWebview.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "localImageCopied",
          relativePath: "../images/pic.png",
          originalPath: "/external/pic.png",
        }),
      );
    });
  });

  describe("handleWorkspaceImage", () => {
    it("should compute relative path from workspace folder for untitled file", () => {
      const document = createMockTextDocument("content");
      document.uri = {
        scheme: "untitled",
        toString: () => "untitled:Untitled-1",
      } as unknown as vscode.Uri;
      (vscode.workspace.workspaceFolders as unknown as
        vscode.WorkspaceFolder[] | undefined) = [
        {
          uri: { fsPath: "/workspace" } as vscode.Uri,
        } as vscode.WorkspaceFolder,
      ];
      (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue(null);

      const message = {
        type: "handleWorkspaceImage",
        sourcePath: "/workspace/images/photo.jpg",
        fileName: "photo.jpg",
        insertPosition: 0,
      };

      imageHandlers.handleWorkspaceImage(
        message,
        makeCtx(document as unknown as vscode.TextDocument),
      );

      expect(mockWebview.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "insertWorkspaceImage",
          relativePath: expect.stringContaining("images/photo.jpg"),
        }),
      );
    });
  });

  describe("Integration - Full workflow", () => {
    it("should handle complete image workflow for untitled file in workspace", async () => {
      const document = createMockTextDocument("content");
      document.uri = {
        scheme: "untitled",
        toString: () => "untitled:Untitled-1",
      } as unknown as vscode.Uri;
      (vscode.workspace.workspaceFolders as unknown as
        vscode.WorkspaceFolder[] | undefined) = [
        {
          uri: { fsPath: "/workspace" } as vscode.Uri,
        } as vscode.WorkspaceFolder,
      ];
      (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue(null);
      (vscode.workspace.fs.createDirectory as jest.Mock).mockResolvedValue(
        undefined,
      );
      (vscode.workspace.fs.writeFile as jest.Mock).mockResolvedValue(undefined);
      // First stat call during save should treat file as non-existent,
      // subsequent calls (e.g. workspace image check) should succeed.
      (vscode.workspace.fs.stat as jest.Mock)
        .mockRejectedValueOnce(new Error("ENOENT"))
        .mockResolvedValue({} as unknown as vscode.FileStat);

      // 1. Resolve image URI
      const resolveMessage = {
        type: "resolveImageUri",
        relativePath: "./images/test.jpg",
        requestId: "resolve-1",
      };
      imageHandlers.handleResolveImageUri(
        resolveMessage,
        makeCtx(document as unknown as vscode.TextDocument),
      );
      expect(mockWebview.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: "imageUriResolved" }),
      );

      // 2. Save image
      const saveMessage = {
        type: "saveImage",
        placeholderId: "placeholder-1",
        name: "test.jpg",
        data: [1, 2, 3],
        targetFolder: "images",
      };
      await imageHandlers.handleSaveImage(
        saveMessage,
        makeCtx(document as unknown as vscode.TextDocument),
      );
      expect(mockWebview.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: "imageSaved" }),
      );

      // 3. Check image in workspace
      const checkMessage = {
        type: "checkImageInWorkspace",
        imagePath: "./images/test.jpg",
        requestId: "check-1",
      };
      await imageHandlers.handleCheckImageInWorkspace(
        checkMessage,
        makeCtx(document as unknown as vscode.TextDocument),
      );
      expect(mockWebview.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: "imageWorkspaceCheck" }),
      );
    });
  });
});
