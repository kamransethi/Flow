const registerCustomEditorProvider = jest.fn(
  (_viewType: string, _provider: unknown, _options: unknown) => ({
    dispose: jest.fn(),
  }),
);
const showWarningMessage = jest.fn();
const stat = jest.fn();
const readFile = jest.fn();

jest.mock("vscode", () => {
  class EventEmitter<T> {
    private listeners: ((e: T) => void)[] = [];
    event = (cb: (e: T) => void) => {
      this.listeners.push(cb);
      return { dispose: () => undefined };
    };
    fire(e: T) {
      for (const l of this.listeners) l(e);
    }
    dispose() {
      this.listeners = [];
    }
  }
  return {
    window: {
      registerCustomEditorProvider,
      showWarningMessage,
      showInformationMessage: jest.fn(),
      showErrorMessage: jest.fn(),
    },
    workspace: {
      fs: {
        stat,
        readFile,
        isWritableFileSystem: () => true,
      },
      asRelativePath: (u: { path: string }) => u.path,
    },
    EventEmitter,
    Uri: {
      parse: (s: string) => ({ toString: () => s, parsed: s, fsPath: s }),
      file: (p: string) => ({ toString: () => `file://${p}`, fsPath: p }),
      joinPath: (base: { path: string }, ...parts: string[]) => ({
        path: [base.path, ...parts].join("/"),
      }),
    },
  };
});

jest.mock("../../../config/extensionConfig", () => ({
  getExtensionConfig: () => ({ theme: "light" }),
}));
jest.mock("../../../core/logger", () => ({
  logInfo: jest.fn(),
  logWarn: jest.fn(),
  logError: jest.fn(),
}));
jest.mock("../../../editor/messageRouter", () => ({
  postToWebview: (
    webview: { postMessage: (m: unknown) => Thenable<boolean> },
    type: string,
    payload: object,
  ) => webview.postMessage({ type, ...payload }),
}));
jest.mock("../../../editor/office/officePanelHtml", () => ({
  buildOfficePanelHtml: () => "<html></html>",
}));

import {
  LARGE_OFFICE_BYTES,
  OFFICE_VIEW_TYPE,
  officeFileTypeForPath,
  registerOfficeEditor,
} from "../../../editor/office/officeCustomEditor";
import { MessageType } from "../../../shared/messageTypes";

type Handler = (msg: Record<string, unknown>) => Promise<void>;

function makeUri(filePath: string) {
  return {
    path: filePath,
    fsPath: filePath,
    toString: () => `file://${filePath}`,
  };
}

interface TestProvider {
  openCustomDocument(u: unknown): { uri: unknown };
  resolveCustomEditor(d: unknown, p: unknown): void;
}

function setup(filePath = "/docs/report.docx") {
  registerOfficeEditor({ extensionUri: { path: "/ext" } } as never);
  const provider = registerCustomEditorProvider.mock.calls.at(
    -1,
  )![1] as TestProvider;
  let handler: Handler = async () => undefined;
  const postMessage = jest.fn().mockResolvedValue(true);
  const panel = {
    onDidDispose: jest.fn(),
    webview: {
      options: {},
      html: "",
      postMessage,
      onDidReceiveMessage: (cb: Handler) => {
        handler = cb;
        return { dispose: jest.fn() };
      },
    },
  };
  const doc = provider.openCustomDocument(makeUri(filePath));
  provider.resolveCustomEditor(doc, panel);
  return {
    panel,
    postMessage,
    send: (msg: Record<string, unknown>) => handler(msg),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  stat.mockResolvedValue({ size: 1000 });
  readFile.mockResolvedValue(new Uint8Array([1, 2, 3]));
  showWarningMessage.mockResolvedValue(undefined);
});

describe("registerOfficeEditor", () => {
  it("registers a single-editor-per-document read-only provider that retains context", () => {
    registerOfficeEditor({} as never);
    expect(registerCustomEditorProvider).toHaveBeenCalledWith(
      OFFICE_VIEW_TYPE,
      expect.any(Object),
      {
        webviewOptions: { retainContextWhenHidden: true },
        supportsMultipleEditorsPerDocument: false,
      },
    );
  });
});

describe("officeFileTypeForPath", () => {
  it("maps the two viewer extensions case-insensitively", () => {
    expect(officeFileTypeForPath("/a/report.DOCX")).toBe("docx");
    expect(officeFileTypeForPath("/a/deck.pptx")).toBe("pptx");
    expect(officeFileTypeForPath("/a/data.xlsx")).toBeNull();
    expect(officeFileTypeForPath("/a/notes.md")).toBeNull();
  });
});

describe("webview handshake", () => {
  it("restricts local resources to the extension and enables scripts", () => {
    const { panel } = setup();
    expect(panel.webview.options).toEqual({
      enableScripts: true,
      localResourceRoots: [{ path: "/ext" }],
    });
  });

  it("sends the docx bytes after READY", async () => {
    const { send, postMessage } = setup("/docs/ready.docx");
    readFile.mockResolvedValueOnce(Buffer.from([1, 2, 3]));
    await send({ type: MessageType.OFFICE_PANEL_READY });
    expect(postMessage).toHaveBeenLastCalledWith({
      type: MessageType.OFFICE_PANEL_LOAD,
      bytes: new Uint8Array([1, 2, 3]),
      fileName: "ready.docx",
      fileType: "docx",
    });
  });

  it("reports the pptx type for presentation files", async () => {
    const { send, postMessage } = setup("/docs/deck.pptx");
    await send({ type: MessageType.OFFICE_PANEL_READY });
    expect(postMessage).toHaveBeenLastCalledWith(
      expect.objectContaining({
        type: MessageType.OFFICE_PANEL_LOAD,
        fileName: "deck.pptx",
        fileType: "pptx",
      }),
    );
  });

  it("reports an unreadable file instead of throwing", async () => {
    const { send, postMessage } = setup("/docs/denied.docx");
    readFile.mockRejectedValueOnce(new Error("EACCES"));
    await send({ type: MessageType.OFFICE_PANEL_READY });
    expect(postMessage).toHaveBeenLastCalledWith(
      expect.objectContaining({
        type: MessageType.OFFICE_PANEL_LOAD,
        fileName: "denied.docx",
        error: expect.stringContaining("EACCES"),
      }),
    );
  });

  it("rejects unsupported extensions without reading", async () => {
    const { send, postMessage } = setup("/docs/data.xlsx");
    await send({ type: MessageType.OFFICE_PANEL_READY });
    expect(stat).not.toHaveBeenCalled();
    expect(readFile).not.toHaveBeenCalled();
    expect(postMessage).toHaveBeenLastCalledWith(
      expect.objectContaining({
        type: MessageType.OFFICE_PANEL_LOAD,
        error: expect.stringContaining(".docx and .pptx"),
      }),
    );
  });

  it("ignores unrelated messages", async () => {
    const { send, postMessage } = setup();
    await send({ type: "somethingElse" });
    expect(postMessage).not.toHaveBeenCalled();
  });
});

describe("large files", () => {
  it("asks before loading and sends nothing when declined", async () => {
    const { send, postMessage } = setup("/docs/huge.docx");
    stat.mockResolvedValueOnce({ size: LARGE_OFFICE_BYTES + 1 });
    showWarningMessage.mockResolvedValueOnce(undefined);
    await send({ type: MessageType.OFFICE_PANEL_READY });
    expect(showWarningMessage).toHaveBeenCalledWith(
      expect.stringContaining("Office document"),
      { modal: true },
      "Open anyway",
    );
    expect(readFile).not.toHaveBeenCalled();
    expect(postMessage).toHaveBeenLastCalledWith(
      expect.objectContaining({
        type: MessageType.OFFICE_PANEL_LOAD,
        error: expect.stringContaining("cancelled"),
      }),
    );
  });

  it("loads the file when the user chooses Open anyway", async () => {
    const { send, postMessage } = setup("/docs/huge.docx");
    stat.mockResolvedValueOnce({ size: LARGE_OFFICE_BYTES + 1 });
    showWarningMessage.mockResolvedValueOnce("Open anyway");
    await send({ type: MessageType.OFFICE_PANEL_READY });
    expect(readFile).toHaveBeenCalled();
    expect(postMessage).toHaveBeenLastCalledWith(
      expect.objectContaining({
        type: MessageType.OFFICE_PANEL_LOAD,
        fileName: "huge.docx",
        fileType: "docx",
      }),
    );
  });
});
