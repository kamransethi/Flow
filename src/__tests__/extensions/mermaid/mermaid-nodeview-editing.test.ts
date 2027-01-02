/** @jest-environment jsdom */

jest.mock("mermaid", () => ({
  __esModule: true,
  default: {
    initialize: jest.fn(),
    parse: jest.fn().mockResolvedValue(true),
    render: jest
      .fn()
      .mockResolvedValue({ svg: "<svg></svg>", bindFunctions: undefined }),
  },
}));

import mermaid from "mermaid";
import { Mermaid } from "../../../webview/extensions/mermaid";
import { applyFlowMode } from "../../../webview/shared/flowTheme";
import { MERMAID_SCHEME_EVENT } from "../../../webview/shared/mermaidScheme";

type MermaidNodeView = {
  dom: HTMLElement;
  update: (node: unknown) => boolean;
  selectNode: () => void;
  deselectNode: () => void;
  destroy: () => void;
};

function createMermaidNodeView(initialText = "graph TD\nA-->B") {
  const extension = Mermaid;
  const nodeViewFactory = (
    extension as unknown as {
      config?: {
        addNodeView?: () => (args: {
          node: any;
          getPos: () => number;
          editor: any;
        }) => MermaidNodeView;
      };
    }
  ).config?.addNodeView?.();

  if (!nodeViewFactory) {
    throw new Error("Mermaid node view factory is unavailable");
  }

  const dispatch = jest.fn();
  const schema = {
    text: jest.fn((text: string) => ({ type: "text", text })),
  };
  const editor = {
    schema,
    state: {
      tr: {
        replaceWith: jest.fn(),
      },
    },
    view: {
      dispatch,
    },
    commands: {
      setNodeSelection: jest.fn(),
    },
  };

  const node = {
    textContent: initialText,
    attrs: { language: "mermaid" },
    nodeSize: initialText.length + 2,
    type: {
      name: "mermaid",
      create: jest.fn((attrs: unknown, content: unknown) => ({
        attrs,
        content,
      })),
    },
  };

  const view = nodeViewFactory({
    node,
    getPos: () => 5,
    editor,
  });

  return { view, editor, node };
}

describe("Mermaid node view editing", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("renders the shared embed card with the hover toolbar", () => {
    const { view } = createMermaidNodeView();
    document.body.appendChild(view.dom);

    expect(view.dom.classList.contains("ui-embed-card")).toBe(true);
    expect(view.dom.classList.contains("mermaid-split-wrapper")).toBe(true);
    expect(view.dom.getAttribute("aria-label")).toBe("Mermaid \u00b7 Inline");
    const labels = Array.from(
      view.dom.querySelectorAll<HTMLElement>(
        ".ui-embed-card-toolbar [data-action]",
      ),
    ).map((b) => b.getAttribute("aria-label"));
    expect(labels).toEqual([
      "Open in diagram viewer",
      "Copy Mermaid source",
      "Export",
      "More actions",
    ]);
    // The old header with text buttons is gone.
    expect(view.dom.querySelector(".mermaid-code-header")).toBeNull();
  });

  it("double-click edits in place instead of opening the source view", () => {
    const { view } = createMermaidNodeView();
    document.body.appendChild(view.dom);

    const listener = jest.fn();
    window.addEventListener("mermaid:edit-source", listener);
    view.dom.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    window.removeEventListener("mermaid:edit-source", listener);

    expect(listener).not.toHaveBeenCalled();
    expect(view.dom.dataset.state).toBe("edit");
    expect(
      view.dom.querySelector<HTMLTextAreaElement>(".mermaid-source-editor")
        ?.value,
    ).toBe("graph TD\nA-->B");
  });

  it("More → Open in text editor still reaches the Markdown source", () => {
    const { view } = createMermaidNodeView();
    document.body.appendChild(view.dom);

    let emittedDetail: { code: string } | null = null;
    const listener = (e: Event) => {
      emittedDetail = (e as CustomEvent<{ code: string }>).detail;
    };
    window.addEventListener("mermaid:edit-source", listener);
    view.dom.querySelector<HTMLButtonElement>('[data-action="more"]')!.click();
    document
      .querySelector<HTMLButtonElement>('.ui-menu [data-id="open-source"]')!
      .click();
    window.removeEventListener("mermaid:edit-source", listener);

    expect(emittedDetail).toMatchObject({ code: "graph TD\nA-->B" });
  });

  it("More offers Convert to drawing", () => {
    const { view } = createMermaidNodeView();
    document.body.appendChild(view.dom);
    view.dom.querySelector<HTMLButtonElement>('[data-action="more"]')!.click();
    const item = document.querySelector<HTMLElement>(
      '.ui-menu [data-id="convert-to-drawing"]',
    );
    expect(item?.textContent).toContain("Convert to drawing");
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  });

  it("stops ProseMirror from handling events inside the card controls", () => {
    const { view } = createMermaidNodeView();
    document.body.appendChild(view.dom);
    const stop = (view as unknown as { stopEvent: (e: Event) => boolean })
      .stopEvent;
    const toolbarBtn = view.dom.querySelector<HTMLElement>(
      '[data-action="open"]',
    )!;
    const evt = new MouseEvent("mousedown", { bubbles: true });
    Object.defineProperty(evt, "target", { value: toolbarBtn });
    expect(stop(evt)).toBe(true);

    view.dom.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    const ta = view.dom.querySelector<HTMLElement>(".mermaid-source-editor")!;
    const key = new KeyboardEvent("keydown", { key: "Backspace" });
    Object.defineProperty(key, "target", { value: ta });
    expect(stop(key)).toBe(true);
  });
});

describe("Mermaid theme", () => {
  const flush = async () => {
    for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0));
  };

  afterEach(() => {
    document.documentElement.removeAttribute("data-theme");
    document.body.removeAttribute("data-theme");
  });

  // Node views from earlier tests are never destroyed and also re-render, so
  // assert on the delta this view contributes rather than absolute counts.
  it("re-renders with the new theme on Flow theme change, until destroyed", async () => {
    applyFlowMode("light");
    const { view } = createMermaidNodeView();
    await flush();
    const render = mermaid.render as jest.Mock;
    const init = mermaid.initialize as jest.Mock;

    render.mockClear();
    init.mockClear();
    applyFlowMode("dark");
    await flush();
    const withView = render.mock.calls.length;
    expect(withView).toBeGreaterThan(0);
    expect(init).toHaveBeenLastCalledWith(
      expect.objectContaining({ theme: "dark" }),
    );

    view.destroy();
    render.mockClear();
    applyFlowMode("light");
    await flush();
    expect(render.mock.calls.length).toBe(withView - 1);
  });

  it("re-renders with the new scheme when the colour scheme changes", async () => {
    applyFlowMode("light");
    const { view } = createMermaidNodeView();
    await flush();
    const init = mermaid.initialize as jest.Mock;
    init.mockClear();
    document.documentElement.dataset.mermaidColorScheme = "forest";
    window.dispatchEvent(new CustomEvent(MERMAID_SCHEME_EVENT));
    await flush();
    delete document.documentElement.dataset.mermaidColorScheme;
    view.destroy();
    expect(init).toHaveBeenLastCalledWith(
      expect.objectContaining({ theme: "forest" }),
    );
  });
});
