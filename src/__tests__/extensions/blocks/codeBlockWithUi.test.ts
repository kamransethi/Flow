/** @jest-environment jsdom */

jest.mock("@tiptap/extension-code-block-lowlight", () => ({
  CodeBlockLowlight: {
    extend: (config: unknown) => ({
      config,
      configure: () => ({ config }),
    }),
  },
}));

import { CodeBlockWithUi } from "../../../webview/extensions/codeBlockShikiWithUi";

describe("CodeBlockWithUi node view", () => {
  beforeEach(() => {
    Object.assign(navigator, {
      clipboard: {
        writeText: jest.fn().mockResolvedValue(undefined),
      },
    });
  });

  it("renders a language select and copy button", () => {
    const extension = CodeBlockWithUi;
    const nodeViewFactory = (
      extension as unknown as {
        config?: {
          addNodeView?: () => (args: {
            node: any;
            getPos: () => number;
            editor: any;
          }) => {
            dom: HTMLElement;
          };
        };
      }
    ).config?.addNodeView?.();

    if (!nodeViewFactory) {
      throw new Error("CodeBlockWithUi node view factory missing");
    }

    const dispatch = jest.fn();
    const view = nodeViewFactory({
      node: {
        type: { name: "codeBlock" },
        attrs: { language: "typescript" },
        textContent: "const value = 1;",
      },
      getPos: () => 10,
      editor: {
        state: {
          tr: { setNodeMarkup: jest.fn(() => ({ step: "setNodeMarkup" })) },
        },
        view: { dispatch },
      },
    });

    expect(view.dom.querySelector(".code-block-ui-language")).not.toBeNull();
    expect(view.dom.querySelector(".code-block-ui-copy")).not.toBeNull();
  });

  it("shows the current language in the toolbar's language select", () => {
    const extension = CodeBlockWithUi;
    const nodeViewFactory = (
      extension as unknown as {
        config?: {
          addNodeView?: () => (args: {
            node: any;
            getPos: () => number;
            editor: any;
          }) => {
            dom: HTMLElement;
          };
        };
      }
    ).config?.addNodeView?.();

    if (!nodeViewFactory) {
      throw new Error("CodeBlockWithUi node view factory missing");
    }

    const view = nodeViewFactory({
      node: {
        type: { name: "codeBlock" },
        attrs: { language: "typescript" },
        textContent: "const value = 1;",
      },
      getPos: () => 10,
      editor: {
        state: { tr: { setNodeMarkup: jest.fn() } },
        view: { dispatch: jest.fn() },
      },
    });

    const input = view.dom.querySelector(
      ".code-block-ui-language input",
    ) as HTMLInputElement;
    expect(input.value).toBe("TypeScript");
    expect(view.dom.querySelector("button.code-block-ui-language")).toBeNull();
  });

  it("copies the code block contents", async () => {
    const extension = CodeBlockWithUi;
    const nodeViewFactory = (
      extension as unknown as {
        config?: {
          addNodeView?: () => (args: {
            node: any;
            getPos: () => number;
            editor: any;
          }) => {
            dom: HTMLElement;
          };
        };
      }
    ).config?.addNodeView?.();

    if (!nodeViewFactory) {
      throw new Error("CodeBlockWithUi node view factory missing");
    }

    const view = nodeViewFactory({
      node: {
        type: { name: "codeBlock" },
        attrs: { language: "typescript" },
        textContent: "const value = 1;",
      },
      getPos: () => 10,
      editor: {
        state: {
          tr: { setNodeMarkup: jest.fn(() => ({ step: "setNodeMarkup" })) },
        },
        view: { dispatch: jest.fn() },
      },
    });

    const copyButton = view.dom.querySelector(
      ".code-block-ui-copy",
    ) as HTMLButtonElement;
    copyButton.click();

    await Promise.resolve();

    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      "const value = 1;",
    );
  });
});
