/** @jest-environment jsdom */

/**
 * Tests for CodeBlockWithUi — the lowlight-based code block extension with
 * its single toolbar (language select, Wrap, Copy, Turn into paragraph) and
 * inherited markdown serialization.
 *
 * CodeBlockLowlight inherits parseMarkdown/renderMarkdown from
 * @tiptap/extension-code-block — serialization is NOT our responsibility.
 *
 * Covers:
 *  1. NodeView — language select, Wrap, Copy and Turn into paragraph are present
 *  2. Language select — choosing a language edits the fence; no card is opened
 *  3. Copy button — copies code text to clipboard
 *  4. update() — reflects language changes in the DOM
 */

jest.mock("@tiptap/extension-code-block-lowlight", () => ({
  __esModule: true,
  CodeBlockLowlight: {
    extend(config: Record<string, unknown>) {
      const extObj = {
        name: "codeBlock",
        config,
        configure: () => ({ name: "codeBlock", config }),
        addNodeView: config.addNodeView
          ? () =>
              (
                config.addNodeView as unknown as (this: unknown) => unknown
              ).call(extObj)
          : undefined,
      };
      return extObj;
    },
  },
}));

import {
  CODE_BLOCK_LANGUAGES,
  CodeBlockWithUi,
  codeBlockLanguageLabel,
  focusCodeBlockLanguage,
  withoutAutoHighlight,
} from "../../../webview/extensions/codeBlockShikiWithUi";

type NodeViewFactory = (args: {
  node: any;
  getPos: () => number | undefined;
  editor: any;
}) => {
  dom: HTMLElement;
  contentDOM?: HTMLElement;
  update?: (updatedNode: any) => boolean;
  stopEvent?: (event: Event) => boolean;
};

function getNodeViewFactory(): NodeViewFactory {
  const ext = CodeBlockWithUi as any;
  const factory = ext.addNodeView ?? ext.config?.addNodeView;
  if (!factory) throw new Error("addNodeView is missing from CodeBlockWithUi");
  return factory();
}

// ------------------------------------------------------------------
// 2 & 3. NodeView — UI elements and language-change transaction
// ------------------------------------------------------------------
describe("CodeBlockWithUi node view", () => {
  beforeEach(() => {
    delete document.documentElement.dataset.codeBlockWrap;
    Object.assign(navigator, {
      clipboard: {
        writeText: jest.fn().mockResolvedValue(undefined),
      },
    });
  });

  function createView(
    overrides: Partial<{
      language: string;
      textContent: string;
      getPos: () => number | undefined;
    }> = {},
  ) {
    const nodeViewFactory = getNodeViewFactory();

    const node = {
      type: { name: "codeBlock" },
      attrs: { language: overrides.language ?? "typescript" },
      textContent: overrides.textContent ?? "const x = 1;",
    };
    const setNodeMarkup = jest.fn();
    const dispatch = jest.fn();
    const focus = jest.fn();
    const tr = { doc: { nodeAt: () => node }, setNodeMarkup };
    const view = nodeViewFactory({
      node,
      getPos: overrides.getPos ?? (() => 5),
      editor: { state: { tr }, view: { dispatch, focus } },
    });
    return Object.assign(view, { setNodeMarkup, dispatch, focus });
  }

  function languageInput(view: { dom: HTMLElement }): HTMLInputElement {
    return view.dom.querySelector(
      ".code-block-ui-language input",
    ) as HTMLInputElement;
  }

  function choose(input: HTMLInputElement, search: string): void {
    input.focus();
    input.value = search;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      }),
    );
  }

  it("renders a language select for the current language", () => {
    const view = createView({ language: "python" });
    const input = languageInput(view);
    expect(input).not.toBeNull();
    expect(input.getAttribute("role")).toBe("combobox");
    expect(input.getAttribute("aria-label")).toBe("Language");
    expect(input.value).toBe("Python");
  });

  it("shows an unlisted language as written", () => {
    const view = createView({ language: "yaml" });
    expect(languageInput(view).value).toBe("yaml");
  });

  it("renders one headerless embed card with the code as its body", () => {
    const view = createView();
    expect(view.dom.classList.contains("ui-embed-card")).toBe(true);
    expect(view.dom.classList.contains("code-block-ui")).toBe(true);
    expect(view.dom.dataset.embedType).toBe("code");
    expect(view.dom.querySelector(".code-block-ui-header")).toBeNull();
    expect(view.dom.querySelector(".code-block-ui-separator")).toBeNull();
    const pre = view.dom.querySelector(".ui-embed-card-body > pre");
    expect(pre?.classList.contains("code-block-ui-pre")).toBe(true);
    expect(pre?.firstElementChild).toBe(view.contentDOM);
  });

  it("orders the toolbar language, Wrap, Copy, Turn into paragraph", () => {
    const view = createView({ language: "python" });
    const toolbar = view.dom.querySelector(".ui-embed-card-toolbar")!;
    expect(
      [...toolbar.children].map((c) => (c as HTMLElement).className),
    ).toEqual([
      expect.stringContaining("code-block-ui-language"),
      expect.stringContaining("code-block-ui-wrap"),
      expect.stringContaining("code-block-ui-copy"),
      expect.stringContaining("code-block-ui-unwrap"),
    ]);
  });

  it("renders Turn into paragraph as an icon button", () => {
    const view = createView();
    const btn = view.dom.querySelector(
      ".code-block-ui-unwrap",
    ) as HTMLButtonElement;
    expect(btn.textContent).toBe("");
    expect(btn.getAttribute("aria-label")).toBe("Turn into paragraph");
    expect(btn.querySelector(".codicon")).not.toBeNull();
  });

  it("renders Copy as an icon button with the copy codicon", () => {
    const view = createView();
    const btn = view.dom.querySelector(
      ".code-block-ui-copy",
    ) as HTMLButtonElement | null;
    expect(btn).not.toBeNull();
    expect(btn!.textContent).toBe("");
    expect(btn!.querySelector(".codicon-copy")).not.toBeNull();
    expect(btn!.getAttribute("aria-label")).toBe("Copy code");
  });

  it("renders Wrap beside Copy and labels an unconfigured language as Plain text", () => {
    const view = createView({ language: "" });
    const wrapButton = view.dom.querySelector(
      ".code-block-ui-wrap",
    ) as HTMLButtonElement | null;
    expect(wrapButton?.textContent).toBe("");
    expect(wrapButton?.querySelector(".codicon-word-wrap")).not.toBeNull();
    expect(wrapButton?.getAttribute("aria-label")).toBe(
      "Toggle code block word wrap",
    );
    expect(wrapButton?.getAttribute("aria-pressed")).toBe("true");
    expect(languageInput(view).value).toBe("Plain text");
  });

  it("labels a legacy `plaintext` fence and a null language as Plain text", () => {
    expect(languageInput(createView({ language: "plaintext" })).value).toBe(
      "Plain text",
    );
    expect(languageInput(createView({ language: "" })).value).toBe(
      "Plain text",
    );
    expect(codeBlockLanguageLabel(null)).toBe("Plain text");
  });

  it("offers one Plain text option (no separate None)", () => {
    const plain = CODE_BLOCK_LANGUAGES.filter((l) =>
      /^(none|plain ?text)$/i.test(l.label),
    );
    expect(plain).toEqual([{ value: "", label: "Plain text" }]);
  });

  it("turns wrapping off when Wrap is clicked", () => {
    const view = createView();
    const wrapButton = view.dom.querySelector(
      ".code-block-ui-wrap",
    ) as HTMLButtonElement;

    wrapButton.click();

    expect(document.documentElement.dataset.codeBlockWrap).toBe("disabled");
    expect(wrapButton.getAttribute("aria-pressed")).toBe("false");
  });

  it("exposes a contentDOM for ProseMirror to mount code content", () => {
    const view = createView();
    expect(view.contentDOM).toBeInstanceOf(HTMLElement);
    expect((view.contentDOM as HTMLElement).tagName).toBe("CODE");
  });

  it("choosing a language edits the fence and opens no card", () => {
    const view = createView({ getPos: () => 10 });
    const opened = jest.fn();
    view.dom.addEventListener("flow:open-block-properties", opened);

    choose(languageInput(view), "pyth");

    expect(view.setNodeMarkup).toHaveBeenCalledWith(10, undefined, {
      language: "python",
    });
    expect(view.dispatch).toHaveBeenCalledTimes(1);
    expect(opened).not.toHaveBeenCalled();
  });

  it("ignores a language choice when getPos returns undefined", () => {
    const view = createView({ getPos: () => undefined });
    choose(languageInput(view), "pyth");
    expect(view.dispatch).not.toHaveBeenCalled();
  });

  it("Escape in the closed language select hands focus back to the editor", () => {
    const view = createView();
    languageInput(view).dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    expect(view.focus).toHaveBeenCalled();
  });

  it("focusCodeBlockLanguage reveals the toolbar and focuses the select", () => {
    const view = createView();
    document.body.appendChild(view.dom);
    expect(focusCodeBlockLanguage(view.dom)).toBe(true);
    expect(document.activeElement).toBe(languageInput(view));
    expect(view.dom.classList.contains("code-block-ui-engaged")).toBe(true);
    languageInput(view).blur();
    expect(view.dom.classList.contains("code-block-ui-engaged")).toBe(false);
    expect(focusCodeBlockLanguage(document.createElement("div"))).toBe(false);
    view.dom.remove();
  });

  it("ignores header mutations but not edits inside the code", () => {
    const view = createView() as ReturnType<typeof createView> & {
      ignoreMutation?: (m: { type: string; target: Node }) => boolean;
    };
    const header = view.dom.querySelector(".code-block-ui-copy") as Node;
    expect(
      view.ignoreMutation?.({ type: "characterData", target: header }),
    ).toBe(true);
    expect(
      view.ignoreMutation?.({ type: "attributes", target: view.dom }),
    ).toBe(true);
    expect(
      view.ignoreMutation?.({
        type: "characterData",
        target: view.contentDOM as Node,
      }),
    ).toBe(false);
    expect(view.ignoreMutation?.({ type: "selection", target: header })).toBe(
      false,
    );
  });

  it("copies text to clipboard when the copy button is clicked", async () => {
    const view = createView({ textContent: 'print("hello")' });
    const btn = view.dom.querySelector(
      ".code-block-ui-copy",
    ) as HTMLButtonElement;
    btn.click();
    for (let i = 0; i < 3; i++) await Promise.resolve();
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      'print("hello")',
    );
    expect(btn.getAttribute("aria-label")).toBe("Copied");
    expect(btn.querySelector(".codicon-check")).not.toBeNull();
  });

  it("update() reflects a new language on the label and code element", () => {
    const view = createView({ language: "typescript" });
    const input = languageInput(view);
    const code = view.contentDOM as HTMLElement;

    const accepted = view.update!({
      type: { name: "codeBlock" },
      attrs: { language: "python" },
      textContent: "x = 1",
    });

    expect(accepted).toBe(true);
    expect(input.value).toBe("Python");
    expect(code.className).toBe("language-python");
  });

  it("update() rejects nodes of a different type", () => {
    const view = createView();
    const accepted = view.update!({
      type: { name: "paragraph" },
      attrs: {},
      textContent: "",
    });
    expect(accepted).toBe(false);
  });
});

describe("withoutAutoHighlight", () => {
  it("leaves a block with no language uncoloured, keeps explicit highlighting", () => {
    const highlight = jest.fn(() => ({ type: "root", children: [] }));
    const highlightAuto = jest.fn();
    const base = { highlight, highlightAuto } as unknown as Parameters<
      typeof withoutAutoHighlight
    >[0];
    const lowlight = withoutAutoHighlight(base);
    expect(lowlight.highlightAuto("const x = 1; // prose").children).toEqual([
      { type: "text", value: "const x = 1; // prose" },
    ]);
    expect(highlightAuto).not.toHaveBeenCalled();
    lowlight.highlight("javascript", "const x = 1;");
    expect(highlight).toHaveBeenCalledWith("javascript", "const x = 1;");
  });
});
