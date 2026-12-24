/** @jest-environment jsdom */

/**
 * Mermaid in-card split editor (UX review P-27/P-28): Edit stays in the
 * WYSIWYG editor, the preview re-renders live (debounced), Cancel restores,
 * Apply to note writes the source back, and parser errors show a readable, escaped
 * error card with the line number.
 */

jest.mock("mermaid", () => ({
  __esModule: true,
  default: {
    initialize: jest.fn(),
    parse: jest.fn(),
    render: jest.fn(),
  },
}));

import mermaid from "mermaid";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import {
  MERMAID_PREVIEW_DEBOUNCE_MS,
  Mermaid,
  describeMermaidError,
} from "../../../webview/extensions/mermaid";

const parse = mermaid.parse as jest.Mock;
const render = mermaid.render as jest.Mock;

const SOURCE = "```mermaid\ngraph TD\n  A-->B\n```";

function parseErrorFor(text: string): Error {
  const e = new Error(
    `Parse error on line 2:\n${text}\n-----^\nExpecting 'SEMI', 'NEWLINE', got '<img src=x onerror=alert(1)>'`,
  ) as Error & { hash?: unknown };
  e.hash = { loc: { first_line: 2 } };
  return e;
}

function makeEditor(markdown = SOURCE): Editor {
  const element = document.createElement("div");
  document.body.appendChild(element);
  const editor = new Editor({
    element,
    extensions: [
      Mermaid,
      StarterKit.configure({ codeBlock: false }),
      Markdown.configure({ markedOptions: { gfm: true } }),
    ],
  });
  editor.commands.setContent(markdown, { contentType: "markdown" });
  return editor;
}

async function flush(): Promise<void> {
  for (let i = 0; i < 6; i++) await Promise.resolve();
}

async function advance(ms: number): Promise<void> {
  jest.advanceTimersByTime(ms);
  await flush();
}

function card(editor: Editor): HTMLElement {
  const el = editor.view.dom.querySelector<HTMLElement>(
    ".mermaid-split-wrapper",
  );
  if (!el) throw new Error("no mermaid card");
  return el;
}

function textarea(editor: Editor): HTMLTextAreaElement {
  const el = card(editor).querySelector<HTMLTextAreaElement>(
    "textarea.mermaid-source-editor",
  );
  if (!el) throw new Error("not editing");
  return el;
}

function type(el: HTMLTextAreaElement, value: string): void {
  el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

function button(root: HTMLElement, label: string): HTMLButtonElement {
  const b = Array.from(root.querySelectorAll<HTMLButtonElement>("button")).find(
    (x) => x.textContent?.trim() === label,
  );
  if (!b) throw new Error(`no ${label} button`);
  return b;
}

/** Spec 170: the split editor opens from More → Edit inline. */
function editInline(root: HTMLElement): void {
  root.querySelector<HTMLButtonElement>('[data-action="more"]')!.click();
  document
    .querySelector<HTMLElement>('.ui-menu [data-id="edit-inline"]')!
    .click();
}

let editor: Editor;

beforeEach(() => {
  jest.useFakeTimers();
  document.body.innerHTML = "";
  parse.mockReset().mockResolvedValue(true);
  render.mockReset().mockImplementation(async (_id: string, code: string) => ({
    svg: `<svg data-code="${code.length}"></svg>`,
  }));
});

afterEach(() => {
  editor?.destroy();
  jest.useRealTimers();
});

describe("Mermaid card", () => {
  it("renders the preview inside the shared embed card", async () => {
    editor = makeEditor();
    await flush();
    const root = card(editor);
    expect(root.classList.contains("ui-embed-card")).toBe(true);
    expect(root.dataset.embedType).toBe("mermaid");
    expect(root.dataset.state).toBe("ready");
    expect(root.querySelector(".mermaid-render-block svg")).not.toBeNull();
    const actions = Array.from(
      root.querySelectorAll<HTMLElement>(
        ".ui-embed-card-toolbar [data-action]",
      ),
    ).map((b) => b.dataset.action);
    expect(actions).toEqual(["open", "copy", "export", "more"]);
  });

  it("shows the shared empty state for an empty diagram", async () => {
    editor = makeEditor("```mermaid\n```");
    await flush();
    const root = card(editor);
    expect(root.dataset.state).toBe("empty");
    expect(root.querySelector(".ui-empty-state")?.textContent).toContain(
      "Empty Mermaid diagram",
    );
  });
});

describe("Mermaid split editor", () => {
  it("Edit inline opens source and live preview in the card, without leaving the editor", async () => {
    editor = makeEditor();
    await flush();
    const sourceEvents = jest.fn();
    window.addEventListener("mermaid:edit-source", sourceEvents);

    editInline(card(editor));
    await flush();

    window.removeEventListener("mermaid:edit-source", sourceEvents);
    expect(sourceEvents).not.toHaveBeenCalled();
    expect(card(editor).dataset.state).toBe("edit");
    expect(textarea(editor).value).toBe("graph TD\n  A-->B");
    expect(
      card(editor).querySelector(".ui-embed-card-live svg"),
    ).not.toBeNull();
  });

  it("double-click on the preview opens the diagram viewer (spec 170)", async () => {
    editor = makeEditor();
    await flush();
    const opened = jest.fn();
    window.addEventListener("diagram:open-viewer", opened);
    card(editor)
      .querySelector(".mermaid-render-block")!
      .dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    window.removeEventListener("diagram:open-viewer", opened);
    expect(card(editor).dataset.state).toBe("ready");
    expect((opened.mock.calls[0][0] as CustomEvent).detail).toMatchObject({
      kind: "mermaid",
      index: 1,
      svg: expect.stringContaining("<svg"),
    });
  });

  it("numbers source lines and shows a validity pill after validation", async () => {
    editor = makeEditor();
    await flush();
    editInline(card(editor));
    const initial = card(editor).querySelector(".ui-embed-card-source")!;
    expect(
      (initial.querySelector(".text-diagram-status") as HTMLElement).hidden,
    ).toBe(true);
    await flush();
    const source = card(editor).querySelector(".ui-embed-card-source")!;
    expect(source.querySelectorAll(".text-diagram-ln")).toHaveLength(2);
    expect(
      source.querySelector(".text-diagram-filetab")?.textContent,
    ).toContain("Mermaid diagram");
    expect(
      (source.querySelector(".text-diagram-status") as HTMLElement).hidden,
    ).toBe(false);
    expect(source.querySelector(".text-diagram-status")?.textContent).toBe(
      "Valid",
    );
    type(textarea(editor), "graph TD\nA-->B\nB-->C");
    expect(source.querySelectorAll(".text-diagram-ln")).toHaveLength(3);
    parse.mockRejectedValueOnce(parseErrorFor("graph TD\nA-->"));
    type(textarea(editor), "graph TD\nA-->");
    await advance(MERMAID_PREVIEW_DEBOUNCE_MS);
    expect(source.querySelector(".text-diagram-status")?.textContent).toBe(
      "Invalid",
    );
  });

  it("re-renders the live preview once typing pauses (debounced)", async () => {
    editor = makeEditor();
    await flush();
    editInline(card(editor));
    await flush();
    render.mockClear();

    type(textarea(editor), "graph TD\n  A-->C");
    type(textarea(editor), "graph TD\n  A-->CD");
    await advance(MERMAID_PREVIEW_DEBOUNCE_MS - 10);
    expect(render).not.toHaveBeenCalled();

    await advance(20);
    expect(render).toHaveBeenCalledTimes(1);
    expect(render.mock.calls[0][1]).toBe("graph TD\n  A-->CD");
    expect(
      card(editor)
        .querySelector(".ui-embed-card-live svg")
        ?.getAttribute("data-code"),
    ).toBe(String("graph TD\n  A-->CD".length));
    // The document is untouched until Apply to note.
    expect(editor.getMarkdown()).toContain("A-->B");
  });

  it("Cancel restores the original diagram and leaves the document unchanged", async () => {
    editor = makeEditor();
    await flush();
    const before = editor.getMarkdown();
    editInline(card(editor));
    await flush();
    type(textarea(editor), "graph LR\n  X-->Y");
    await advance(MERMAID_PREVIEW_DEBOUNCE_MS);

    button(card(editor), "Cancel").click();
    await flush();

    expect(card(editor).dataset.state).toBe("ready");
    expect(card(editor).querySelector("textarea")).toBeNull();
    expect(editor.getMarkdown()).toBe(before);
  });

  it("Escape in the source cancels; Mod+Enter applies", async () => {
    editor = makeEditor();
    await flush();
    const before = editor.getMarkdown();
    editInline(card(editor));
    type(textarea(editor), "graph LR\n  X-->Y");
    textarea(editor).dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await flush();
    expect(editor.getMarkdown()).toBe(before);

    editInline(card(editor));
    type(textarea(editor), "graph LR\n  X-->Y");
    textarea(editor).dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        ctrlKey: true,
        metaKey: true,
        bubbles: true,
      }),
    );
    await flush();
    // (StarterKit's trailing-node paragraph adds the trailing blank line.)
    expect(editor.getMarkdown()).toBe(
      before.replace("graph TD\n  A-->B", "graph LR\n  X-->Y"),
    );
  });

  it("Apply to note writes the new source back as the same mermaid fence", async () => {
    editor = makeEditor("Intro\n\n" + SOURCE + "\n\nOutro");
    await flush();
    editInline(card(editor));
    await flush();
    type(textarea(editor), "sequenceDiagram\n  A->>B: hi");
    button(card(editor), "Apply to note").click();
    await flush();

    expect(card(editor).dataset.state).not.toBe("edit");
    expect(editor.getMarkdown()).toBe(
      "Intro\n\n```mermaid\nsequenceDiagram\n  A->>B: hi\n```\n\nOutro",
    );
    expect(editor.state.doc.child(1).type.name).toBe("mermaid");
  });
});

describe("Mermaid error card", () => {
  it("shows the parser line number and escapes the message", async () => {
    parse.mockRejectedValue(parseErrorFor("graph TD\nA-->"));
    editor = makeEditor("```mermaid\ngraph TD\nA-->\n```");
    await flush();

    const root = card(editor);
    expect(root.dataset.state).toBe("error");
    const err = root.querySelector<HTMLElement>(".ui-inline-error")!;
    expect(err.getAttribute("role")).toBe("alert");
    expect(err.textContent).not.toContain("Diagram Error");
    expect(err.querySelector(".ui-inline-error-reason")?.textContent).toMatch(
      /^Line 2: Expecting 'SEMI', 'NEWLINE', got '<img src=x onerror=alert\(1\)>'$/,
    );
    // Rendered as text: no element was injected from the message.
    expect(root.querySelector("img")).toBeNull();
    expect(
      root.querySelector(".ui-embed-card-error-detail")?.textContent,
    ).toContain("-----^");
  });

  it("offers Edit diagram from the error card", async () => {
    parse.mockRejectedValue(parseErrorFor("x"));
    editor = makeEditor();
    await flush();
    button(card(editor), "Edit diagram").click();
    expect(card(editor).dataset.state).toBe("edit");
  });

  it("shows the error card in the live pane while editing, then the diagram once fixed", async () => {
    editor = makeEditor();
    await flush();
    editInline(card(editor));
    await flush();

    parse.mockRejectedValueOnce(parseErrorFor("graph TD\nA-->"));
    type(textarea(editor), "graph TD\nA-->");
    await advance(MERMAID_PREVIEW_DEBOUNCE_MS);
    const live = card(editor).querySelector<HTMLElement>(
      ".ui-embed-card-live",
    )!;
    expect(
      live.querySelector(".ui-inline-error-reason")?.textContent,
    ).toContain("Line 2");
    expect(textarea(editor).getAttribute("aria-invalid")).toBe("true");

    type(textarea(editor), "graph TD\nA-->B");
    await advance(MERMAID_PREVIEW_DEBOUNCE_MS);
    expect(live.querySelector(".ui-inline-error")).toBeNull();
    expect(live.querySelector("svg")).not.toBeNull();
    expect(textarea(editor).hasAttribute("aria-invalid")).toBe(false);
  });
});

describe("describeMermaidError", () => {
  it("reads the line from the message and keeps the expectation as summary", () => {
    const info = describeMermaidError(parseErrorFor("a"));
    expect(info.line).toBe(2);
    expect(info.summary).toMatch(/^Expecting 'SEMI'/);
  });

  it("falls back to hash.loc.first_line", () => {
    const e = Object.assign(new Error("Lexical error: bad token"), {
      hash: { loc: { first_line: 7 } },
    });
    expect(describeMermaidError(e)).toMatchObject({
      line: 7,
      summary: "Lexical error: bad token",
    });
  });

  it("handles non-Error values and missing line numbers", () => {
    expect(describeMermaidError("No diagram type detected")).toMatchObject({
      line: null,
      summary: "No diagram type detected",
    });
    expect(describeMermaidError(undefined).summary).toBe(
      "Invalid diagram syntax",
    );
  });
});
