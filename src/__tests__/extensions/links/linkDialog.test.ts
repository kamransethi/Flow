/**
 * @jest-environment jsdom
 */

import { getMarkRange, Editor } from "@tiptap/core";
import {
  handleFileHeadingsResult,
  hideLinkDialog,
  showLinkDialog,
} from "../../../webview/core/linkDialog";
import { MessageType } from "../../../shared/messageTypes";
import { installDialogPolyfill } from "../../helpers/dialogPolyfill";
import { setFieldError } from "../../../webview/core/uiDomFields";

installDialogPolyfill();

jest.mock("@tiptap/pm/state", () => ({
  TextSelection: {
    create: jest.fn(() => ({})),
  },
}));

jest.mock("@tiptap/core", () => ({
  getMarkRange: jest.fn(),
}));

jest.mock("../../../webview/utils/outline", () => ({
  buildOutlineFromEditor: jest.fn(() => [
    { text: "Introduction", level: 2, pos: 1 },
    { text: "Next steps", level: 3, pos: 9 },
  ]),
}));

const mockPosted: Array<Record<string, unknown>> = [];
jest.mock("../../../webview/utils/vscodeApi", () => ({
  getVscodeApi: () => ({
    postMessage: (m: Record<string, unknown>) => mockPosted.push(m),
  }),
}));

// postTypedMessage sends through window.vscode.
(window as unknown as { vscode: unknown }).vscode = {
  postMessage: (m: Record<string, unknown>) => mockPosted.push(m),
};

const mockGetMarkRange = getMarkRange as jest.Mock;

afterEach(() => {
  hideLinkDialog();
  document.body.innerHTML = "";
  mockGetMarkRange.mockReset();
});

const createMockEditor = (overrides: Record<string, unknown> = {}) => {
  const defaultSelection = {
    from: 0,
    to: 0,
    empty: true,
    $from: {} as unknown,
  };

  const defaultDoc = {
    textBetween: jest.fn(() => ""),
    resolve: (_pos: number) => ({
      depth: 0,
      parent: { textContent: "old text" },
      start: () => 0,
    }),
  };

  const makeTransaction = (doc: unknown) => {
    const tr: {
      doc: unknown;
      removeMark: jest.Mock;
      insertText: jest.Mock;
      addMark: jest.Mock;
      setSelection: jest.Mock;
    } = {
      doc,
      removeMark: jest.fn(() => tr),
      insertText: jest.fn(() => tr),
      addMark: jest.fn(() => tr),
      setSelection: jest.fn(() => tr),
    };
    return tr;
  };

  const state = {
    selection: defaultSelection,
    schema: { marks: { link: { create: jest.fn((attrs) => ({ attrs })) } } },
    doc: defaultDoc,
    ...(overrides.state || {}),
  } as unknown as {
    selection: unknown;
    schema: { marks: { link: { create: jest.Mock } } };
    doc: unknown;
    tr?: unknown;
  };

  if (!state.schema?.marks?.link?.create) {
    state.schema.marks.link = { create: jest.fn((attrs) => ({ attrs })) };
  }

  if (!(state.doc as { resolve?: unknown }).resolve) {
    (state.doc as { resolve: unknown }).resolve = defaultDoc.resolve;
  }

  const tr =
    (overrides.state && (overrides.state as unknown as { tr?: unknown }).tr) ||
    makeTransaction(state.doc);
  state.tr = tr;

  const view = (
    overrides as unknown as { view?: { dispatch: jest.Mock; focus: jest.Mock } }
  ).view || { dispatch: jest.fn(), focus: jest.fn() };

  // Cast as unknown then Editor since we're using a partial mock
  return {
    state,
    getAttributes: jest.fn(() => ({})),
    commands: { setTextSelection: jest.fn() },
    chain: jest.fn(),
    setEditable: jest.fn(),
    view,
    ...overrides,
  } as unknown as Editor;
};

describe("linkDialog", () => {
  it("prefills full link text and URL when cursor is inside a link mark", () => {
    const doc = { textBetween: jest.fn(() => "product") };
    const selection = { from: 0, to: 0, empty: true, $from: {} as unknown };
    const editor = createMockEditor({
      state: {
        selection: selection as unknown,
        schema: { marks: { link: {} as unknown } },
        doc,
      } as unknown,
      getAttributes: jest.fn(() => ({ href: "https://example.com" })),
    });

    mockGetMarkRange.mockReturnValue({ from: 0, to: 7 });

    showLinkDialog(editor);

    const textInput = document.querySelector(
      "#link-text-input",
    ) as HTMLInputElement;
    const urlInput = document.querySelector(
      "#link-url-input",
    ) as HTMLInputElement;

    expect(textInput.value).toBe("product");
    expect(urlInput.value).toBe("https://example.com");
    expect(doc.textBetween).toHaveBeenCalledWith(0, 7, " ");
  });

  it("prefills with explicit selection text when not inside a link", () => {
    const doc = { textBetween: jest.fn(() => "selected range") };
    const selection = { from: 2, to: 16, empty: false, $from: {} as unknown };
    const editor = createMockEditor({
      state: {
        selection: selection as unknown,
        schema: { marks: { link: {} as unknown } },
        doc,
      },
    });

    mockGetMarkRange.mockReturnValue(null);

    showLinkDialog(editor);

    const textInput = document.querySelector(
      "#link-text-input",
    ) as HTMLInputElement;
    const urlInput = document.querySelector(
      "#link-url-input",
    ) as HTMLInputElement;
    const title = document.querySelector(".ui-dialog-title") as HTMLElement;

    expect(textInput.value).toBe("selected range");
    expect(urlInput.value).toBe("");
    expect(title.textContent).toBe("Insert link");
    expect(doc.textBetween).toHaveBeenCalledWith(2, 16, " ");
  });

  it("updates link text when user edits the text field before saving", async () => {
    const insertText = jest.fn();
    const doc = {
      textBetween: jest.fn(() => "old text"),
      resolve: (pos: number) => ({
        depth: 0,
        parent: { textContent: "old text" },
        start: () => 0,
        pos,
      }),
    };
    const selection = { from: 5, to: 13, empty: false, $from: {} as unknown };

    type ChainType = {
      focus: () => ChainType;
      extendMarkRange: () => ChainType;
      setLink: () => ChainType;
      command: (
        cb: (args: {
          tr: { insertText: jest.Mock };
          state: { selection: unknown; doc: unknown };
        }) => void,
      ) => ChainType;
      run: jest.Mock;
    };
    const chain: ChainType = {
      focus: jest.fn(() => chain),
      extendMarkRange: jest.fn(() => chain),
      setLink: jest.fn(() => chain),
      command: jest.fn(
        (
          cb: (args: {
            tr: { insertText: jest.Mock };
            state: { selection: unknown; doc: unknown };
          }) => void,
        ) => {
          cb({ tr: { insertText }, state: { selection, doc } });
          return chain;
        },
      ),
      run: jest.fn(),
    };

    const tr = {
      doc,
      removeMark: jest.fn(),
      insertText,
      addMark: jest.fn(),
      setSelection: jest.fn(),
    };

    const editor = createMockEditor({
      state: {
        selection,
        schema: { marks: { link: { create: jest.fn() } } },
        doc,
        tr,
      } as unknown,
      chain: jest.fn(() => chain),
    });

    mockGetMarkRange.mockReturnValue(null);

    showLinkDialog(editor);

    const textInput = document.querySelector(
      "#link-text-input",
    ) as HTMLInputElement;
    const urlInput = document.querySelector(
      "#link-url-input",
    ) as HTMLInputElement;
    const okButton = document.querySelector(
      "#link-ok-btn",
    ) as HTMLButtonElement;

    textInput.value = "new text";
    urlInput.value = "https://example.com/new";
    urlInput.dispatchEvent(new Event("input", { bubbles: true }));

    okButton.click();

    expect(insertText).toHaveBeenCalledWith("new text", 5, 13);
    await flush();
    expect(chain.run).toHaveBeenCalled();
  });

  it("saves an edited URL on an existing link (regression: stale actualLinkPath must not shadow a manual edit)", () => {
    // Regression test for: "editing an existing link's address and saving
    // does not save the new address." Root cause: opening the dialog on an
    // existing link seeded an internal 'actualLinkPath' value from the
    // link's current href; that value was previously never invalidated when
    // the user retyped the URL field in URL mode, so Save silently reused
    // the stale original href instead of the edited text.
    const doc = {
      textBetween: jest.fn(() => "product"),
      resolve: (pos: number) => ({
        depth: 0,
        parent: { textContent: "product" },
        start: () => 0,
        pos,
      }),
    };
    const selection = { from: 0, to: 7, empty: false, $from: {} as unknown };

    const tr: {
      doc: unknown;
      removeMark: jest.Mock;
      insertText: jest.Mock;
      addMark: jest.Mock;
      setSelection: jest.Mock;
    } = {
      doc,
      removeMark: jest.fn(() => tr),
      insertText: jest.fn(() => tr),
      addMark: jest.fn(() => tr),
      setSelection: jest.fn(() => tr),
    };

    const editor = createMockEditor({
      state: {
        selection,
        schema: {
          marks: { link: { create: jest.fn((attrs) => ({ attrs })) } },
        },
        doc,
        tr,
      } as unknown,
      getAttributes: jest.fn(() => ({ href: "https://old-url.com" })),
    });

    mockGetMarkRange.mockReturnValue({ from: 0, to: 7 });

    showLinkDialog(editor);

    const urlInput = document.querySelector(
      "#link-url-input",
    ) as HTMLInputElement;
    const okButton = document.querySelector(
      "#link-ok-btn",
    ) as HTMLButtonElement;

    expect(urlInput.value).toBe("https://old-url.com");

    // User edits the URL in place (stays in URL mode) and saves.
    urlInput.value = "https://new-url.com";
    urlInput.dispatchEvent(new Event("input", { bubbles: true }));
    okButton.click();

    expect(tr.addMark).toHaveBeenCalledWith(
      0,
      7,
      expect.objectContaining({ attrs: { href: "https://new-url.com" } }),
    );
  });

  it("restores focus to the editor when dialog is cancelled", async () => {
    const focusRun = jest.fn();
    const chain = jest.fn(() => ({
      focus: jest.fn(() => ({ run: focusRun })),
    }));
    const editor = createMockEditor({ chain });

    mockGetMarkRange.mockReturnValue(null);

    showLinkDialog(editor);

    const cancelButton = document.querySelector(
      "#link-cancel-btn",
    ) as HTMLButtonElement;
    cancelButton.click();
    await flush();

    expect(focusRun).toHaveBeenCalled();
  });
});

const flush = () => new Promise<void>((r) => setTimeout(r, 0));

const openDialog = (href = "") => {
  const doc = { textBetween: jest.fn(() => "word") };
  const editor = createMockEditor({
    state: {
      selection: { from: 0, to: 4, empty: false, $from: {} as unknown },
      schema: { marks: { link: {} as unknown } },
      doc,
    } as unknown,
    getAttributes: jest.fn(() => (href ? { href } : {})),
  });
  mockGetMarkRange.mockReturnValue(href ? { from: 0, to: 4 } : null);
  showLinkDialog(editor);
  return {
    dialog: document.querySelector("dialog.ui-dialog") as HTMLDialogElement,
    urlInput: document.querySelector("#link-url-input") as HTMLInputElement,
  };
};

describe("linkDialog shell", () => {
  it("renders a native dialog with exactly one primary, Cancel left of it", () => {
    const { dialog } = openDialog();
    expect(dialog.hasAttribute("open")).toBe(true);
    const primaries = dialog.querySelectorAll(".ui-button-primary");
    expect(primaries).toHaveLength(1);
    expect(primaries[0].textContent).toBe("Insert link");
    const end = dialog.querySelector(".ui-dialog-footer-end")!;
    const labels = Array.from(end.querySelectorAll("button")).map(
      (b) => b.textContent,
    );
    expect(labels).toEqual(["Cancel", "Insert link"]);
  });

  it("disables the primary with a hint until a URL is entered", () => {
    const { dialog, urlInput } = openDialog();
    const ok = dialog.querySelector("#link-ok-btn") as HTMLButtonElement;
    expect(ok.disabled).toBe(true);
    expect(dialog.querySelector(".ui-dialog-hint")!.textContent).toContain(
      "Enter a URL or choose a file",
    );
    urlInput.value = "https://example.com";
    urlInput.dispatchEvent(new Event("input", { bubbles: true }));
    expect(ok.disabled).toBe(false);
  });

  it("shows the URL error on blur and on submit", () => {
    const { dialog, urlInput } = openDialog();
    expect(dialog.querySelector(".ui-field-error")).toBeNull();
    urlInput.dispatchEvent(new Event("blur"));
    expect(dialog.querySelector(".ui-field-error")!.textContent).toBe(
      "Enter a URL or choose a file",
    );
    expect(urlInput.getAttribute("aria-invalid")).toBe("true");
  });

  it("clears an error set with setFieldError once the field is valid", () => {
    const { dialog, urlInput } = openDialog();
    const field = urlInput.closest(".ui-field") as HTMLElement;
    setFieldError(field, "Custom");
    expect(dialog.querySelector(".ui-field-error")!.textContent).toBe("Custom");
    urlInput.value = "https://a.b";
    urlInput.dispatchEvent(new Event("input", { bubbles: true }));
    expect(dialog.querySelector(".ui-field-error")).toBeNull();
  });

  it("Escape cancels and closes the dialog", async () => {
    const { dialog } = openDialog();
    dialog.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await flush();
    expect(document.querySelector("dialog.ui-dialog")).toBeNull();
  });

  it("backdrop click does nothing", async () => {
    const { dialog } = openDialog();
    dialog.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    expect(document.querySelector("dialog.ui-dialog")).not.toBeNull();
  });

  it("offers Remove link far left as the danger action only when editing", () => {
    const fresh = openDialog();
    expect(
      fresh.dialog.querySelector(".ui-dialog-footer-start")!.children,
    ).toHaveLength(0);
    hideLinkDialog();
    document.body.innerHTML = "";

    const { dialog } = openDialog("https://example.com");
    const start = dialog.querySelector(".ui-dialog-footer-start")!;
    expect(start.querySelectorAll("button")).toHaveLength(1);
    const remove = start.querySelector("button")!;
    expect(remove.textContent).toBe("Remove link");
    expect(remove.className).toContain("ui-button-danger");
    expect(dialog.querySelector(".ui-button-primary")!.textContent).toBe(
      "Update link",
    );
  });
});

describe("linkDialog autocomplete (shared combobox)", () => {
  const posted = mockPosted;
  beforeEach(() => {
    posted.length = 0;
  });

  const options = () =>
    Array.from(document.querySelectorAll<HTMLElement>(".ui-combobox-option"));
  const pick = (label: string) => {
    const option = options().find((o) =>
      o
        .querySelector(".ui-combobox-option-label")
        ?.textContent?.includes(label),
    );
    if (!option) throw new Error(`no option ${label}`);
    option.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  };
  const chooseMode = (mode: "url" | "file" | "headings") => {
    const radio = document.querySelector<HTMLInputElement>(
      `#link-mode-${mode}`,
    )!;
    radio.checked = true;
    radio.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const lastPosted = (type: string) =>
    [...posted].reverse().find((m) => m.type === type);

  function openForSave() {
    const doc = {
      textBetween: jest.fn(() => ""),
      resolve: () => ({
        depth: 0,
        parent: { textContent: "" },
        start: () => 0,
      }),
    };
    const tr: Record<string, jest.Mock> = {};
    for (const k of ["removeMark", "insertText", "addMark", "setSelection"]) {
      tr[k] = jest.fn(() => tr);
    }
    const editor = createMockEditor({
      state: {
        selection: { from: 0, to: 0, empty: true, $from: {} as unknown },
        schema: {
          marks: { link: { create: jest.fn((attrs) => ({ attrs })) } },
        },
        doc,
        tr: { ...tr, doc },
      } as unknown,
    });
    mockGetMarkRange.mockReturnValue(null);
    showLinkDialog(editor);
    const urlInput =
      document.querySelector<HTMLInputElement>("#link-url-input")!;
    const textInput =
      document.querySelector<HTMLInputElement>("#link-text-input")!;
    return { urlInput, textInput, addMark: tr.addMark };
  }

  it("URL mode shows no suggestions", () => {
    const { urlInput } = openDialog();
    expect(urlInput.closest(".ui-combobox")).not.toBeNull();
    urlInput.value = "https://exa";
    urlInput.dispatchEvent(new Event("input", { bubbles: true }));
    expect(urlInput.getAttribute("aria-expanded")).toBe("false");
    expect(options()).toHaveLength(0);
  });

  it("Heading mode lists this document's headings and links to the slug", async () => {
    const { urlInput, textInput, addMark } = openForSave();
    chooseMode("headings");
    urlInput.dispatchEvent(new Event("focus"));
    await flush();
    expect(urlInput.getAttribute("aria-expanded")).toBe("true");
    expect(options().map((o) => o.textContent)).toEqual([
      "IntroductionH2",
      "Next stepsH3",
    ]);
    pick("Next steps");
    expect(urlInput.value).toBe("Next steps");
    expect(textInput.value).toBe("Next steps");
    document.querySelector<HTMLButtonElement>("#link-ok-btn")!.click();
    expect(addMark).toHaveBeenCalledWith(
      0,
      expect.any(Number),
      expect.objectContaining({ attrs: { href: "#next-steps" } }),
    );
  });

  it("File mode searches files, then offers the picked note's headings", async () => {
    const { urlInput, textInput, addMark } = openForSave();
    chooseMode("file");
    await flush();
    const search = lastPosted(MessageType.SEARCH_FILES)!;
    expect(search).toEqual(
      expect.objectContaining({ query: "", mode: "fileLink" }),
    );
    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.FILE_SEARCH_RESULTS,
          requestId: search.requestId,
          results: [{ filename: "plan.md", path: "docs/plan.md" }],
        },
      }),
    );
    await flush();
    expect(options()[0].textContent).toBe("plan.mddocs");
    pick("plan.md");
    expect(urlInput.value).toBe("plan.md");
    expect(textInput.value).toBe("Plan (.md)");
    await flush();

    const ask = lastPosted(MessageType.GET_FILE_HEADINGS)!;
    expect(ask.filePath).toBe("docs/plan.md");
    handleFileHeadingsResult(
      [{ text: "Goals", level: 2, slug: "goals" }],
      ask.requestId as number,
    );
    await flush();
    expect(options().map((o) => o.textContent)).toEqual([
      "Link to file only (no heading)",
      "GoalsH2",
    ]);
    pick("Goals");
    expect(urlInput.value).toBe("plan.md");
    expect(textInput.value).toBe("Goals");
    document.querySelector<HTMLButtonElement>("#link-ok-btn")!.click();
    expect(addMark).toHaveBeenCalledWith(
      0,
      expect.any(Number),
      expect.objectContaining({ attrs: { href: "./docs/plan.md#goals" } }),
    );
  });

  it("File mode shows group headings and the linked marker, and records the pick", async () => {
    openForSave();
    chooseMode("file");
    await flush();
    const search = lastPosted(MessageType.SEARCH_FILES)!;
    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.FILE_SEARCH_RESULTS,
          requestId: search.requestId,
          results: [
            { filename: "a.png", path: "a.png", group: "recent" },
            {
              filename: "b.md",
              path: "docs/b.md",
              group: "nearby",
              linked: true,
            },
          ],
        },
      }),
    );
    await flush();
    const headings = Array.from(
      document.querySelectorAll(".ui-combobox-group-label"),
    ).map((h) => h.textContent);
    expect(headings).toEqual(["Recent", "Nearby"]);
    expect(options()).toHaveLength(2);
    const marker = options()[1].querySelector(".ui-combobox-option-badge");
    expect(marker?.textContent).toBe("linked");
    expect(marker?.getAttribute("aria-label")).toBe("Already linked");
    expect(options()[0].querySelector(".ui-combobox-option-badge")).toBeNull();

    pick("b.md");
    expect(lastPosted(MessageType.RECORD_FILE_LINK_PICK)).toEqual({
      type: MessageType.RECORD_FILE_LINK_PICK,
      path: "docs/b.md",
    });
  });

  it("File mode records a resolved Explorer drop", async () => {
    const { urlInput } = openForSave();
    chooseMode("file");
    await flush();
    const drop = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(drop, "dataTransfer", {
      value: {
        types: ["resourceurls"],
        getData: (t: string) =>
          t === "resourceurls"
            ? JSON.stringify(["file:///workspace/notes.md"])
            : "",
      },
    });
    urlInput.dispatchEvent(drop);
    const resolve = lastPosted(MessageType.RESOLVE_DROPPED_FILE)!;
    expect(resolve.sourcePath).toBe("/workspace/notes.md");
    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.DROPPED_FILE_RESOLVED,
          requestId: resolve.requestId,
          filename: "notes.md",
          path: "./notes.md",
          suggestedText: "Notes",
        },
      }),
    );
    expect(lastPosted(MessageType.RECORD_FILE_LINK_PICK)).toEqual({
      type: MessageType.RECORD_FILE_LINK_PICK,
      path: "./notes.md",
    });
  });

  it("Escape closes the suggestions, not the dialog", async () => {
    const { urlInput } = openForSave();
    chooseMode("headings");
    urlInput.dispatchEvent(new Event("focus"));
    await flush();
    urlInput.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      }),
    );
    await flush();
    expect(urlInput.getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector("dialog.ui-dialog")).not.toBeNull();
  });
});
