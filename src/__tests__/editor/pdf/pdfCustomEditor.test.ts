const registerCustomEditorProvider = jest.fn(
  (_viewType: string, _provider: unknown, _options: unknown) => ({
    dispose: jest.fn(),
  }),
);
const executeCommand = jest.fn();
const showWarningMessage = jest.fn();
const openExternal = jest.fn();
const stat = jest.fn();
const readFile = jest.fn();
const writeFile = jest.fn();
const fsDelete = jest.fn();
const showSaveDialog = jest.fn();

class CancellationError extends Error {}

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
      showSaveDialog,
      showInformationMessage: jest.fn(),
      showErrorMessage: jest.fn(),
    },
    commands: { executeCommand },
    env: { openExternal },
    workspace: {
      fs: {
        stat,
        readFile,
        writeFile,
        delete: fsDelete,
        isWritableFileSystem: () => true,
      },
      asRelativePath: (u: { path: string }) => u.path,
    },
    EventEmitter,
    CancellationError,
    FilePermission: { Readonly: 1 },
    ViewColumn: { Beside: -2, Active: -1 },
    Uri: {
      parse: (s: string) => ({ toString: () => s, parsed: s, fsPath: s }),
      file: (p: string) => ({ toString: () => `file://${p}`, fsPath: p }),
      joinPath: (base: { path: string }, ...parts: string[]) => ({
        path: [base.path, ...parts].join("/"),
      }),
    },
  };
});
const mockConfig = { themeOverride: "light", pdfPreRenderPages: 3 };
let configListener: (cfg: typeof mockConfig) => void = () => undefined;
jest.mock("../../../config/extensionConfig", () => ({
  getExtensionConfig: () => mockConfig,
  onConfigChange: (cb: (cfg: typeof mockConfig) => void) => {
    configListener = cb;
    return { dispose: jest.fn() };
  },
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
jest.mock("../../../editor/pdf/pdfPanelHtml", () => ({
  buildPdfPanelHtml: () => "<html></html>",
}));

import {
  LARGE_PDF_BYTES,
  PDF_VIEW_TYPE,
  confirmAndOpenPdfLink,
  openPdfInTab,
  registerPdfEditor,
  toPlainBytes,
} from "../../../editor/pdf/pdfCustomEditor";
import { MessageType } from "../../../shared/messageTypes";

type Handler = (msg: Record<string, unknown>) => Promise<void>;

function makeUri(path: string, fragment = "") {
  return {
    path,
    fragment,
    fsPath: path,
    toString: () =>
      `file://${path}${fragment ? `#${fragment}` : ""}`.replace(/#.*/, ""),
  };
}

interface TestProvider {
  openCustomDocument(u: unknown, ctx: { backupId?: string }): { uri: unknown };
  resolveCustomEditor(d: unknown, p: unknown): void;
  onDidChangeCustomDocument(cb: (e: unknown) => void): unknown;
  saveCustomDocument(d: unknown, t: unknown): Promise<void>;
  saveCustomDocumentAs(d: unknown, dest: unknown, t: unknown): Promise<void>;
  revertCustomDocument(d: unknown): Promise<void>;
  backupCustomDocument(
    d: unknown,
    ctx: { destination: unknown },
    t: unknown,
  ): Promise<{ id: string; delete(): void }>;
}

function token() {
  const listeners: (() => void)[] = [];
  return {
    isCancellationRequested: false,
    onCancellationRequested: (cb: () => void) => {
      listeners.push(cb);
      return { dispose: () => undefined };
    },
    cancel: () => listeners.forEach((l) => l()),
  };
}

function setup(uri = makeUri("/docs/a.pdf"), backupId?: string) {
  registerPdfEditor({ extensionUri: { path: "/ext" } } as never);
  const provider = registerCustomEditorProvider.mock.calls.at(
    -1,
  )![1] as TestProvider;
  let handler: Handler = async () => undefined;
  let onDispose: () => void = () => undefined;
  const postMessage = jest.fn().mockResolvedValue(true);
  const panel = {
    viewColumn: 2,
    reveal: jest.fn(),
    onDidDispose: (cb: () => void) => {
      onDispose = cb;
    },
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
  const doc = provider.openCustomDocument(uri, { backupId });
  provider.resolveCustomEditor(doc, panel);
  return {
    uri,
    doc,
    provider,
    panel,
    postMessage,
    send: (msg: Record<string, unknown>) => handler(msg),
    dispose: () => onDispose(),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  stat.mockResolvedValue({ size: 1000 });
  readFile.mockResolvedValue(new Uint8Array([1, 2, 3]));
  writeFile.mockResolvedValue(undefined);
  fsDelete.mockResolvedValue(undefined);
});

describe("registerPdfEditor", () => {
  it("registers a single-editor-per-document provider that retains context", () => {
    registerPdfEditor({} as never);
    expect(registerCustomEditorProvider).toHaveBeenCalledWith(
      PDF_VIEW_TYPE,
      expect.any(Object),
      {
        webviewOptions: { retainContextWhenHidden: true },
        supportsMultipleEditorsPerDocument: false,
      },
    );
  });
});

describe("webview handshake", () => {
  it("restricts local resources to the extension and enables scripts", () => {
    const { panel } = setup(makeUri("/docs/opts.pdf"));
    expect(panel.webview.options).toEqual({
      enableScripts: true,
      localResourceRoots: [{ path: "/ext" }],
    });
  });

  it("sends the file bytes after READY", async () => {
    const { send, postMessage } = setup(makeUri("/docs/ready.pdf"));
    readFile.mockResolvedValueOnce(Buffer.from([1, 2, 3]));
    await send({ type: MessageType.PDF_PANEL_READY });
    expect(postMessage).toHaveBeenLastCalledWith({
      type: MessageType.PDF_PANEL_LOAD,
      bytes: new Uint8Array([1, 2, 3]),
      fileName: "ready.pdf",
      fragment: "",
      preRenderPages: 3,
    });
  });

  it("reports an unreadable file instead of throwing", async () => {
    readFile.mockRejectedValueOnce(new Error("EACCES"));
    const { send, postMessage } = setup(makeUri("/docs/denied.pdf"));
    await send({ type: MessageType.PDF_PANEL_READY });
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.PDF_PANEL_ERROR,
      message: expect.stringContaining("EACCES"),
    });
  });

  it("asks before loading a very large PDF and honours a refusal", async () => {
    stat.mockResolvedValueOnce({ size: LARGE_PDF_BYTES + 1 });
    showWarningMessage.mockResolvedValueOnce(undefined);
    const { send, postMessage } = setup(makeUri("/docs/huge.pdf"));
    await send({ type: MessageType.PDF_PANEL_READY });
    expect(readFile).not.toHaveBeenCalled();
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: MessageType.PDF_PANEL_ERROR }),
    );
  });

  it("loads a large PDF when the user agrees", async () => {
    stat.mockResolvedValueOnce({ size: LARGE_PDF_BYTES + 1 });
    showWarningMessage.mockResolvedValueOnce("Open anyway");
    const { send, postMessage } = setup(makeUri("/docs/huge2.pdf"));
    await send({ type: MessageType.PDF_PANEL_READY });
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: MessageType.PDF_PANEL_LOAD }),
    );
  });
});

describe("pdf.preRenderPages", () => {
  afterEach(() => {
    mockConfig.pdfPreRenderPages = 3;
  });

  it("pushes a changed value to open, ready PDF tabs", async () => {
    const ready = setup(makeUri("/docs/pre-ready.pdf"));
    await ready.send({ type: MessageType.PDF_PANEL_READY });
    const booting = setup(makeUri("/docs/pre-booting.pdf"));
    ready.postMessage.mockClear();

    configListener({ ...mockConfig, pdfPreRenderPages: 6 });

    expect(ready.postMessage).toHaveBeenCalledWith({
      type: MessageType.PDF_PANEL_SETTINGS,
      preRenderPages: 6,
    });
    expect(booting.postMessage).not.toHaveBeenCalled();
  });

  it("stays quiet when some other setting changed", async () => {
    const tab = setup(makeUri("/docs/pre-quiet.pdf"));
    await tab.send({ type: MessageType.PDF_PANEL_READY });
    tab.postMessage.mockClear();
    configListener({ ...mockConfig, themeOverride: "dark" });
    expect(tab.postMessage).not.toHaveBeenCalled();
  });

  it("sends the current value with the document", async () => {
    mockConfig.pdfPreRenderPages = 5;
    const { send, postMessage } = setup(makeUri("/docs/pre-load.pdf"));
    await send({ type: MessageType.PDF_PANEL_READY });
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.PDF_PANEL_LOAD,
        preRenderPages: 5,
      }),
    );
  });
});

describe("toPlainBytes", () => {
  it("returns a plain Uint8Array, never a Buffer (Buffer serialises to JSON)", () => {
    const out = toPlainBytes(Buffer.from([1, 2, 3]));
    expect(Buffer.isBuffer(out)).toBe(false);
    expect(Object.getPrototypeOf(out)).toBe(Uint8Array.prototype);
    expect(Array.from(out)).toEqual([1, 2, 3]);
  });

  it("copies out of a pooled buffer so only the file's bytes are sent", () => {
    const pooled = Buffer.from("abc"); // small Buffers are slices of a shared pool
    const out = toPlainBytes(pooled);
    expect(out.byteLength).toBe(3);
    expect(out.buffer.byteLength).toBe(3);
    expect(Buffer.from(out).toString()).toBe("abc");
  });

  it("does not copy when the view already spans its whole buffer", () => {
    const whole = new Uint8Array([9, 8, 7]);
    expect(toPlainBytes(whole).buffer).toBe(whole.buffer);
  });
});

describe("openPdfInTab", () => {
  it("opens a new tab beside the editor and delivers the page with the bytes", async () => {
    const uri = makeUri("/docs/new.pdf");
    await openPdfInTab(uri as never, "page=4");
    expect(executeCommand).toHaveBeenCalledWith(
      "vscode.openWith",
      uri,
      PDF_VIEW_TYPE,
      { viewColumn: -2 },
    );
    const { send, postMessage } = setup(uri);
    await send({ type: MessageType.PDF_PANEL_READY });
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.PDF_PANEL_LOAD,
        fragment: "page=4",
      }),
    );
  });

  it("does not leak a stale page into a later plain open", async () => {
    const uri = makeUri("/docs/stale.pdf");
    await openPdfInTab(uri as never, "page=9");
    await openPdfInTab(uri as never, "");
    const { send, postMessage } = setup(uri);
    await send({ type: MessageType.PDF_PANEL_READY });
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ fragment: "" }),
    );
  });

  it("re-aims an already open, ready tab instead of opening another", async () => {
    const { uri, send, panel, postMessage } = setup(makeUri("/docs/live.pdf"));
    await send({ type: MessageType.PDF_PANEL_READY });
    postMessage.mockClear();
    executeCommand.mockClear();

    await openPdfInTab(uri as never, "page=7");

    expect(executeCommand).not.toHaveBeenCalled();
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.PDF_PANEL_GOTO,
      fragment: "page=7",
    });
    expect(panel.reveal).toHaveBeenCalledWith(2, false);
  });

  it("queues the page for an open tab that has not finished booting", async () => {
    const { uri, send, postMessage } = setup(makeUri("/docs/booting.pdf"));
    await openPdfInTab(uri as never, "page=3");
    expect(postMessage).not.toHaveBeenCalled();
    await send({ type: MessageType.PDF_PANEL_READY });
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.PDF_PANEL_LOAD,
        fragment: "page=3",
      }),
    );
  });

  it("forgets the tab once it is closed", async () => {
    const { uri, dispose } = setup(makeUri("/docs/closed.pdf"));
    dispose();
    await openPdfInTab(uri as never, "");
    expect(executeCommand).toHaveBeenCalledTimes(1);
  });
});

describe("links inside a PDF", () => {
  it.each([
    "file:///etc/passwd",
    "javascript:alert(1)",
    "data:text/html,x",
    "vscode://a/b",
  ])("blocks %s without prompting", async (url) => {
    await confirmAndOpenPdfLink(url);
    expect(showWarningMessage).not.toHaveBeenCalled();
    expect(openExternal).not.toHaveBeenCalled();
  });

  it("opens an https link only after the user confirms", async () => {
    showWarningMessage.mockResolvedValueOnce("Open");
    await confirmAndOpenPdfLink("https://example.com/x");
    expect(showWarningMessage).toHaveBeenCalledWith(
      expect.stringContaining("https://example.com/x"),
      { modal: true },
      "Open",
    );
    expect(openExternal).toHaveBeenCalledTimes(1);
  });

  it("does nothing when the user dismisses the prompt", async () => {
    showWarningMessage.mockResolvedValueOnce(undefined);
    await confirmAndOpenPdfLink("https://example.com/x");
    expect(openExternal).not.toHaveBeenCalled();
  });

  it("routes PDF_PANEL_OPEN_LINK from the webview through the same check", async () => {
    const { send } = setup(makeUri("/docs/links.pdf"));
    await send({
      type: MessageType.PDF_PANEL_OPEN_LINK,
      url: "file:///etc/passwd",
    });
    expect(openExternal).not.toHaveBeenCalled();
    expect(showWarningMessage).not.toHaveBeenCalled();
  });

  it("ignores a non-string url", async () => {
    const { send } = setup(makeUri("/docs/links2.pdf"));
    await send({ type: MessageType.PDF_PANEL_OPEN_LINK, url: 42 });
    expect(showWarningMessage).not.toHaveBeenCalled();
  });
});

describe("editing and saving", () => {
  const SIGNED_INFO = { editable: true, encrypted: false, signed: true };

  /** Answer the next PDF_PANEL_SAVE_REQUEST like the webview does. */
  function answerSaves(
    t: ReturnType<typeof setup>,
    reply: (requestId: string) => Record<string, unknown>,
  ) {
    t.postMessage.mockImplementation(async (m: Record<string, unknown>) => {
      if (m.type === MessageType.PDF_PANEL_SAVE_REQUEST) {
        queueMicrotask(
          () =>
            void t.send({
              type: MessageType.PDF_PANEL_SAVE_RESULT,
              requestId: m.requestId,
              ...reply(m.requestId as string),
            }),
        );
      }
      return true;
    });
  }

  async function untilSaveRequested(t: ReturnType<typeof setup>) {
    for (let i = 0; i < 50; i++) {
      const asked = t.postMessage.mock.calls.some(
        ([m]) => m.type === MessageType.PDF_PANEL_SAVE_REQUEST,
      );
      if (asked) return;
      await new Promise((r) => setTimeout(r, 0));
    }
    throw new Error("the host never asked the webview for its bytes");
  }

  async function ready(path: string) {
    const t = setup(makeUri(path));
    await t.send({ type: MessageType.PDF_PANEL_READY });
    return t;
  }

  it("reports a webview edit to VS Code as a content change", async () => {
    const t = await ready("/docs/dirty.pdf");
    const fired = jest.fn();
    t.provider.onDidChangeCustomDocument(fired);
    await t.send({ type: MessageType.PDF_PANEL_DIRTY });
    expect(fired).toHaveBeenCalledWith({ document: t.doc });
  });

  it("saves the bytes the webview returns over the original file", async () => {
    const t = await ready("/docs/save.pdf");
    answerSaves(t, () => ({ bytes: new Uint8Array([7, 7]) }));
    await t.provider.saveCustomDocument(t.doc, token());
    expect(writeFile).toHaveBeenCalledWith(t.uri, new Uint8Array([7, 7]));
    expect(showWarningMessage).not.toHaveBeenCalled();
  });

  it("fails the save, writing nothing, when the webview reports an error", async () => {
    const t = await ready("/docs/save-error.pdf");
    answerSaves(t, () => ({ error: "boom" }));
    await expect(t.provider.saveCustomDocument(t.doc, token())).rejects.toThrow(
      /boom/,
    );
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("fails the save when the tab is closed before the webview answers", async () => {
    const t = await ready("/docs/closed-mid-save.pdf");
    const saving = t.provider.saveCustomDocument(t.doc, token());
    await untilSaveRequested(t);
    t.dispose();
    await expect(saving).rejects.toThrow(/closed/);
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("stops waiting when VS Code cancels the save", async () => {
    const t = await ready("/docs/cancel.pdf");
    const cancel = token();
    const saving = t.provider.saveCustomDocument(t.doc, cancel);
    await untilSaveRequested(t);
    cancel.cancel();
    await expect(saving).rejects.toBeInstanceOf(CancellationError);
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("writes Save As to the chosen file", async () => {
    const t = await ready("/docs/as.pdf");
    answerSaves(t, () => ({ bytes: new Uint8Array([5]) }));
    const dest = makeUri("/docs/other.pdf");
    await t.provider.saveCustomDocumentAs(t.doc, dest, token());
    expect(writeFile).toHaveBeenCalledWith(dest, new Uint8Array([5]));
  });

  describe("protected files go to a copy", () => {
    it("a signed PDF warns, saves to the chosen copy and never touches the original", async () => {
      const t = await ready("/docs/signed.pdf");
      await t.send({ type: MessageType.PDF_PANEL_DOC_INFO, ...SIGNED_INFO });
      answerSaves(t, () => ({ bytes: new Uint8Array([9]) }));
      showWarningMessage.mockResolvedValueOnce("Save a Copy…");
      const dest = makeUri("/docs/signed (annotated).pdf");
      showSaveDialog.mockResolvedValueOnce(dest);

      await t.provider.saveCustomDocument(t.doc, token());

      expect(showWarningMessage).toHaveBeenCalledWith(
        "This PDF is digitally signed.",
        expect.objectContaining({ modal: true }),
        "Save a Copy…",
      );
      expect(showSaveDialog).toHaveBeenCalledWith(
        expect.objectContaining({
          defaultUri: expect.objectContaining({
            fsPath: "/docs/signed (annotated).pdf",
          }),
        }),
      );
      expect(writeFile).toHaveBeenCalledTimes(1);
      expect(writeFile).toHaveBeenCalledWith(dest, new Uint8Array([9]));
      // The original tab goes back to what is on disk; the copy opens.
      expect(t.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          type: MessageType.PDF_PANEL_LOAD,
          reload: true,
        }),
      );
      expect(executeCommand).toHaveBeenCalledWith(
        "vscode.openWith",
        dest,
        PDF_VIEW_TYPE,
        { viewColumn: 2 },
      );
    });

    it("dismissing the warning cancels the save without writing", async () => {
      const t = await ready("/docs/signed-cancel.pdf");
      await t.send({ type: MessageType.PDF_PANEL_DOC_INFO, ...SIGNED_INFO });
      showWarningMessage.mockResolvedValueOnce(undefined);
      await expect(
        t.provider.saveCustomDocument(t.doc, token()),
      ).rejects.toBeInstanceOf(CancellationError);
      expect(writeFile).not.toHaveBeenCalled();
    });

    it("refuses to write the copy over the original", async () => {
      const t = await ready("/docs/signed-same.pdf");
      await t.send({ type: MessageType.PDF_PANEL_DOC_INFO, ...SIGNED_INFO });
      showWarningMessage.mockResolvedValueOnce("Save a Copy…");
      showSaveDialog.mockResolvedValueOnce(t.uri);
      await expect(
        t.provider.saveCustomDocument(t.doc, token()),
      ).rejects.toBeInstanceOf(CancellationError);
      expect(writeFile).not.toHaveBeenCalled();
    });

    it("an encrypted PDF also goes to a copy", async () => {
      const t = await ready("/docs/locked.pdf");
      await t.send({
        type: MessageType.PDF_PANEL_DOC_INFO,
        editable: true,
        encrypted: true,
        signed: false,
      });
      showWarningMessage.mockResolvedValueOnce(undefined);
      await expect(
        t.provider.saveCustomDocument(t.doc, token()),
      ).rejects.toBeInstanceOf(CancellationError);
      expect(showWarningMessage).toHaveBeenCalledWith(
        "This PDF is encrypted.",
        expect.anything(),
        "Save a Copy…",
      );
    });

    it("a read-only file goes to a copy", async () => {
      const t = await ready("/docs/ro.pdf");
      stat.mockResolvedValue({ size: 10, permissions: 1 });
      showWarningMessage.mockResolvedValueOnce(undefined);
      await expect(
        t.provider.saveCustomDocument(t.doc, token()),
      ).rejects.toBeInstanceOf(CancellationError);
      expect(showWarningMessage).toHaveBeenCalledWith(
        "This PDF can't be changed.",
        expect.anything(),
        "Save a Copy…",
      );
    });

    it("a write refused by the file system offers a copy with the same bytes", async () => {
      const t = await ready("/docs/denied-write.pdf");
      answerSaves(t, () => ({ bytes: new Uint8Array([3]) }));
      writeFile.mockRejectedValueOnce(
        Object.assign(new Error("denied"), { code: "NoPermissions" }),
      );
      showWarningMessage.mockResolvedValueOnce("Save a Copy…");
      const dest = makeUri("/docs/denied-copy.pdf");
      showSaveDialog.mockResolvedValueOnce(dest);
      await t.provider.saveCustomDocument(t.doc, token());
      expect(writeFile).toHaveBeenLastCalledWith(dest, new Uint8Array([3]));
      const requests = t.postMessage.mock.calls.filter(
        ([m]) => m.type === MessageType.PDF_PANEL_SAVE_REQUEST,
      );
      expect(requests).toHaveLength(1);
    });
  });

  it("revert reloads the file and keeps the reader's place", async () => {
    const t = await ready("/docs/revert.pdf");
    t.postMessage.mockClear();
    await t.provider.revertCustomDocument(t.doc);
    expect(t.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.PDF_PANEL_LOAD,
        reload: true,
      }),
    );
  });

  it("backs up the edited bytes and can delete the backup", async () => {
    const t = await ready("/docs/backup.pdf");
    answerSaves(t, () => ({ bytes: new Uint8Array([4]) }));
    const destination = makeUri("/backups/1");
    const backup = await t.provider.backupCustomDocument(
      t.doc,
      { destination },
      token(),
    );
    expect(writeFile).toHaveBeenCalledWith(destination, new Uint8Array([4]));
    expect(backup.id).toBe(destination.toString());
    backup.delete();
    expect(fsDelete).toHaveBeenCalledWith(destination);
  });

  it("restores from a hot-exit backup instead of the file", async () => {
    const t = setup(makeUri("/docs/restored.pdf"), "file:///backups/2");
    await t.send({ type: MessageType.PDF_PANEL_READY });
    expect(readFile).toHaveBeenCalledWith(
      expect.objectContaining({ parsed: "file:///backups/2" }),
    );
  });
});
