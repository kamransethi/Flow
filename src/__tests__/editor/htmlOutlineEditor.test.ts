/**
 * Spec 158: the HTML outline editor's host session and the open command.
 */
import * as vscode from "vscode";
import {
  HtmlOutlineSession,
  HTML_OUTLINE_VIEW_TYPE,
  registerHtmlOutlineEditor,
} from "../../editor/htmlOutlineEditor";
import { openHtmlOutline } from "../../features/htmlOutlineCommand";
import { MessageType } from "../../shared/messageTypes";

interface Posted {
  type: string;
  version?: number;
  fileName?: string;
  previewHtml?: string;
  notice?: string;
  dirty?: boolean;
  outline?: { fieldCount: number };
}

function setup(initial: string) {
  let text = initial;
  let version = 1;
  let dirty = false;
  const posted: Posted[] = [];
  const document = {
    uri: vscode.Uri.file("/deck/talk.html"),
    get version() {
      return version;
    },
    get isDirty() {
      return dirty;
    },
    getText: () => text,
    positionAt: (offset: number) => new vscode.Position(0, offset),
  } as unknown as vscode.TextDocument;
  const deps = {
    document,
    webview: {
      postMessage: jest.fn(async (m: Posted) => {
        posted.push(m);
        return true;
      }),
    },
    nonce: "N",
    baseDir: "/deck",
    roots: ["/deck"],
    readResource: jest.fn(async (p: string) =>
      p === "/deck/logo.png" ? new Uint8Array([1, 2, 3]) : undefined,
    ),
    applyEdit: jest.fn(async (_e: vscode.WorkspaceEdit) => true),
    showSource: jest.fn(async (_r: vscode.Range) => undefined),
    openAsText: jest.fn(async () => undefined),
    openInBrowser: jest.fn(async () => undefined),
    undo: jest.fn(async (_redo: boolean) => undefined),
    getPrefs: jest.fn(() => ({
      editOnSlide: true,
      showEditableHints: true,
      showOutline: false,
    })),
    setPref: jest.fn(async (_k: string, _v: boolean) => undefined),
    toggleFullScreen: jest.fn(async () => undefined),
    save: jest.fn(async () => {
      dirty = false;
      return true;
    }),
    gitSync: jest.fn(async (_message: string) => undefined),
  };
  const session = new HtmlOutlineSession(deps);
  const change = (next: string) => {
    text = next;
    version += 1;
  };
  const setDirty = (value: boolean) => {
    dirty = value;
  };
  return { session, deps, posted, change, setDirty };
}

describe("HtmlOutlineSession", () => {
  afterEach(() => jest.useRealTimers());

  it("answers READY with the outline and the preview page", async () => {
    const { session, posted } = setup(
      `<h1>Hello</h1><p>World</p><img src="logo.png">`,
    );
    await session.handleMessage({ type: MessageType.HTML_OUTLINE_READY });
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({
      type: MessageType.HTML_OUTLINE_LOAD,
      version: 1,
      fileName: "talk.html",
      outline: { fieldCount: 2 },
    });
    expect(posted[0].previewHtml).toContain(`data-flow-outline-seg="0"`);
    // Local resources reach the opaque-origin preview inlined.
    expect(posted[0].previewHtml).toContain(
      `<img src="data:image/png;base64,AQID">`,
    );
  });

  it("re-sends the preview page to a recreated webview on READY (spec 235 retain-off)", async () => {
    const { session, posted } = setup(`<h1>Hello</h1>`);
    await session.handleMessage({ type: MessageType.HTML_OUTLINE_READY });
    expect(posted[0].previewHtml).toContain("Hello");
    // Hide/show with retain off creates a fresh webview that must get its
    // preview page even though the document markup has not changed.
    await session.handleMessage({ type: MessageType.HTML_OUTLINE_READY });
    expect(posted[1].previewHtml).toContain("Hello");
  });

  it("posts HTML_OUTLINE_ERROR when the document cannot be read", async () => {
    const { session, posted, deps } = setup("<p>Hello</p>");
    jest.spyOn(deps.document, "getText").mockImplementationOnce(() => {
      throw new Error("disk unreadable");
    });
    await session.load();
    expect(posted).toEqual([
      {
        type: MessageType.HTML_OUTLINE_ERROR,
        message: "disk unreadable",
      },
    ]);
  });

  it("drops a load overtaken by a newer one", async () => {
    const { session, posted, change, deps } = setup(
      `<p>One</p><img src="logo.png">`,
    );
    let release: () => void = () => undefined;
    deps.readResource.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve(new Uint8Array([1]));
        }),
    );
    const first = session.load();
    change(`<p>Two</p><img src="logo.png">`);
    const second = session.load();
    await second;
    release();
    await first;
    expect(posted).toHaveLength(1);
    expect(posted[0].version).toBe(2);
    expect(posted[0].previewHtml).toContain("Two");
  });

  it("re-sends the preview only when markup outside the text changed", async () => {
    jest.useFakeTimers();
    const { session, posted, change } = setup(`<h1>Hello</h1>`);
    await session.load();
    change(`<h1>Hello there</h1>`);
    session.documentChanged();
    await jest.runAllTimersAsync();
    expect(posted[1].previewHtml).toBeUndefined();
    expect(posted[1].version).toBe(2);
    change(`<h1 class="big">Hello there</h1>`);
    session.documentChanged();
    await jest.runAllTimersAsync();
    expect(posted[2].previewHtml).toContain(`class="big"`);
  });

  it("applies a field edit as one minimal replacement", async () => {
    const { session, deps } = setup(`<p class="lede">Fish &amp; chips</p>`);
    await session.handleMessage({
      type: MessageType.HTML_OUTLINE_EDIT,
      version: 1,
      edits: [{ id: 0, before: "Fish & chips", after: "Fish & peas <3" }],
    });
    expect(deps.applyEdit).toHaveBeenCalledTimes(1);
    const edit = deps.applyEdit.mock.calls[0][0] as unknown as {
      replaces: Array<{ range: vscode.Range; text: string }>;
    };
    expect(edit.replaces).toHaveLength(1);
    const [r] = edit.replaces;
    const src = `<p class="lede">Fish &amp; chips</p>`;
    const out =
      src.slice(0, r.range.start.character) +
      r.text +
      src.slice(r.range.end.character);
    expect(out).toBe(`<p class="lede">Fish &amp; peas &lt;3</p>`);
  });

  it("refuses an edit made against outdated text and refreshes the panel with a notice", async () => {
    const { session, deps, posted, change } = setup(`<p>One</p>`);
    change(`<p>Two</p>`);
    await session.handleMessage({
      type: MessageType.HTML_OUTLINE_EDIT,
      version: 1,
      edits: [{ id: 0, before: "One", after: "Uno" }],
    });
    expect(deps.applyEdit).not.toHaveBeenCalled();
    expect(posted[0].notice).toMatch(/not applied/);
    expect(posted[0].version).toBe(2);
  });

  it("tells the panel when VS Code could not apply the edit", async () => {
    const { session, deps, posted } = setup(`<p>One</p>`);
    deps.applyEdit.mockResolvedValueOnce(false);
    await session.handleMessage({
      type: MessageType.HTML_OUTLINE_EDIT,
      version: 1,
      edits: [{ id: 0, before: "One", after: "Uno" }],
    });
    expect(posted[0].notice).toMatch(/could not be written/);
  });

  it("ignores malformed edits", async () => {
    const { session, deps } = setup(`<p>One</p>`);
    await session.handleMessage({
      type: MessageType.HTML_OUTLINE_EDIT,
      version: 1,
      edits: [{ id: "0" }],
    });
    await session.handleMessage({
      type: MessageType.HTML_OUTLINE_EDIT,
      edits: [],
    });
    expect(deps.applyEdit).not.toHaveBeenCalled();
  });

  it("reveals a field's text in the source and reopens as text", async () => {
    const { session, deps } = setup(`<p>\n  Hello\n</p>`);
    await session.handleMessage({
      type: MessageType.HTML_OUTLINE_REVEAL_SOURCE,
      id: 0,
    });
    const range = deps.showSource.mock.calls[0][0];
    expect([range.start.character, range.end.character]).toEqual([6, 11]);
    await session.handleMessage({
      type: MessageType.HTML_OUTLINE_OPEN,
      as: "text",
    });
    expect(deps.openAsText).toHaveBeenCalled();
  });

  it("opens the page in the system browser, saving unsaved edits first", async () => {
    const { session, deps, setDirty } = setup(`<p>Hello</p>`);
    await session.handleMessage({
      type: MessageType.HTML_OUTLINE_OPEN,
      as: "browser",
    });
    expect(deps.save).not.toHaveBeenCalled();
    expect(deps.openInBrowser).toHaveBeenCalledTimes(1);

    setDirty(true);
    const order: string[] = [];
    deps.save.mockImplementationOnce(async () => {
      order.push("save");
      return true;
    });
    deps.openInBrowser.mockImplementationOnce(async () => {
      order.push("open");
    });
    await session.handleMessage({
      type: MessageType.HTML_OUTLINE_OPEN,
      as: "browser",
    });
    expect(order).toEqual(["save", "open"]);
  });

  it("runs document undo and redo on request (spec 163)", async () => {
    const { session, deps } = setup(`<p>One</p>`);
    await session.handleMessage({
      type: MessageType.HTML_OUTLINE_UNDO,
      redo: false,
    });
    await session.handleMessage({
      type: MessageType.HTML_OUTLINE_UNDO,
      redo: true,
    });
    expect(deps.undo.mock.calls).toEqual([[false], [true]]);
  });
});

describe("HtmlOutlineSession save and Save to Git", () => {
  it("reports the unsaved state with every load", async () => {
    const { session, posted, setDirty } = setup(`<p>Hello</p>`);
    setDirty(true);
    await session.handleMessage({ type: MessageType.HTML_OUTLINE_READY });
    expect(posted[0].dirty).toBe(true);
  });

  it("saves after writing the edit, then reports the file clean", async () => {
    const { session, deps, posted, setDirty } = setup(`<p>Hello</p>`);
    setDirty(true);
    const order: string[] = [];
    deps.applyEdit.mockImplementation(async () => {
      order.push("edit");
      return true;
    });
    deps.save.mockImplementation(async () => {
      order.push("save");
      setDirty(false);
      return true;
    });
    await session.handleMessage({
      type: MessageType.HTML_OUTLINE_EDIT,
      version: 1,
      edits: [{ id: 0, before: "Hello", after: "Hi" }],
      save: true,
    });
    expect(order).toEqual(["edit", "save"]);
    expect(posted.at(-1)).toMatchObject({
      type: MessageType.HTML_OUTLINE_LOAD,
      dirty: false,
    });
  });

  it("saves with no edits when the panel has nothing pending", async () => {
    const { session, deps } = setup(`<p>Hello</p>`);
    await session.handleMessage({
      type: MessageType.HTML_OUTLINE_EDIT,
      version: 1,
      edits: [],
      save: true,
    });
    expect(deps.applyEdit).not.toHaveBeenCalled();
    expect(deps.save).toHaveBeenCalledTimes(1);
  });

  it("does not save when the edit was refused", async () => {
    const { session, deps } = setup(`<p>Hello</p>`);
    await session.handleMessage({
      type: MessageType.HTML_OUTLINE_EDIT,
      version: 1,
      edits: [{ id: 0, before: "Stale", after: "Hi" }],
      save: true,
    });
    expect(deps.save).not.toHaveBeenCalled();
  });

  it("runs Save to Git with the typed message, then refreshes the unsaved state", async () => {
    const { session, deps, posted } = setup(`<p>Hello</p>`);
    await session.handleMessage({
      type: MessageType.TRIGGER_GIT_SYNC,
      commitMessage: "docs: fix title",
    });
    expect(deps.gitSync).toHaveBeenCalledWith("docs: fix title");
    expect(posted.at(-1)?.type).toBe(MessageType.HTML_OUTLINE_LOAD);
  });

  it("ignores Save to Git without a message", async () => {
    const { session, deps } = setup(`<p>Hello</p>`);
    await session.handleMessage({ type: MessageType.TRIGGER_GIT_SYNC });
    expect(deps.gitSync).not.toHaveBeenCalled();
  });

  it("handles messages in the order they arrive, so Save to Git never overtakes an edit", async () => {
    const { session, deps } = setup(`<p>Hello</p>`);
    const order: string[] = [];
    deps.applyEdit.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 20));
      order.push("edit");
      return true;
    });
    deps.gitSync.mockImplementation(async () => {
      order.push("git");
    });
    const edit = session.handleMessage({
      type: MessageType.HTML_OUTLINE_EDIT,
      version: 1,
      edits: [{ id: 0, before: "Hello", after: "Hi" }],
    });
    const git = session.handleMessage({
      type: MessageType.TRIGGER_GIT_SYNC,
      commitMessage: "m",
    });
    await Promise.all([edit, git]);
    expect(order).toEqual(["edit", "git"]);
  });
});

describe("registerHtmlOutlineEditor retain policy (spec 235)", () => {
  it("drops retainContextWhenHidden because the TextDocument is the source of truth", () => {
    const register = jest.fn(() => ({ dispose: jest.fn() }));
    (
      vscode.window as unknown as { registerCustomEditorProvider: jest.Mock }
    ).registerCustomEditorProvider = register;
    registerHtmlOutlineEditor({
      extensionUri: vscode.Uri.file("/ext"),
      subscriptions: [],
    } as unknown as vscode.ExtensionContext);
    expect(register).toHaveBeenCalledWith(
      HTML_OUTLINE_VIEW_TYPE,
      expect.any(Object),
      {
        webviewOptions: { retainContextWhenHidden: false },
        supportsMultipleEditorsPerDocument: false,
      },
    );
  });
});

describe("openHtmlOutline", () => {
  const exec = vscode.commands.executeCommand as jest.Mock;
  const windowMock = vscode.window as unknown as {
    activeTextEditor: unknown;
    showOpenDialog: jest.Mock;
  };

  beforeEach(() => {
    exec.mockReset();
    windowMock.activeTextEditor = undefined;
    windowMock.showOpenDialog.mockReset();
  });

  it("opens the given file with the outline editor", async () => {
    const uri = vscode.Uri.file("/a/page.htm");
    await openHtmlOutline(uri);
    expect(exec).toHaveBeenCalledWith(
      "vscode.openWith",
      uri,
      HTML_OUTLINE_VIEW_TYPE,
    );
  });

  it("uses the active HTML text editor from the palette", async () => {
    const uri = vscode.Uri.file("/a/Deck.HTML");
    windowMock.activeTextEditor = { document: { uri } };
    await openHtmlOutline();
    expect(exec).toHaveBeenCalledWith(
      "vscode.openWith",
      uri,
      HTML_OUTLINE_VIEW_TYPE,
    );
    expect(windowMock.showOpenDialog).not.toHaveBeenCalled();
  });

  it("asks for a file otherwise, and does nothing when cancelled", async () => {
    windowMock.activeTextEditor = {
      document: { uri: vscode.Uri.file("/a/notes.md") },
    };
    windowMock.showOpenDialog.mockResolvedValueOnce(undefined);
    await openHtmlOutline();
    expect(windowMock.showOpenDialog).toHaveBeenCalled();
    expect(exec).not.toHaveBeenCalled();
  });

  it("sends the remembered toggles with the outline and stores a change (spec 163)", async () => {
    const { session, deps, posted } = setup(`<p>One</p>`);
    await session.handleMessage({ type: MessageType.HTML_OUTLINE_READY });
    expect(posted[0]).toMatchObject({
      prefs: { editOnSlide: true, showEditableHints: true, showOutline: false },
    });
    await session.handleMessage({
      type: MessageType.HTML_OUTLINE_PREF,
      key: "showOutline",
      value: true,
    });
    await session.handleMessage({
      type: MessageType.HTML_OUTLINE_PREF,
      key: "bogus",
      value: true,
    });
    await session.handleMessage({
      type: MessageType.HTML_OUTLINE_PREF,
      key: "editOnSlide",
      value: "yes",
    });
    expect(deps.setPref.mock.calls).toEqual([["showOutline", true]]);
  });

  it("toggles full screen once per change and undoes it on dispose (spec 163)", async () => {
    const { session, deps } = setup(`<p>One</p>`);
    const fs = (on: boolean) =>
      session.handleMessage({ type: MessageType.HTML_OUTLINE_FULL_SCREEN, on });
    await fs(false);
    expect(deps.toggleFullScreen).not.toHaveBeenCalled();
    await fs(true);
    await fs(true);
    expect(deps.toggleFullScreen).toHaveBeenCalledTimes(1);
    await fs(false);
    expect(deps.toggleFullScreen).toHaveBeenCalledTimes(2);
    await fs(true);
    session.dispose();
    expect(deps.toggleFullScreen).toHaveBeenCalledTimes(4);
    session.dispose();
    expect(deps.toggleFullScreen).toHaveBeenCalledTimes(4);
  });
});
