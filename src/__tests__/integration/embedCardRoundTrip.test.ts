/** @jest-environment jsdom */

/**
 * Export fidelity for the embed-card work (spec 125 WP-C1): moving Mermaid,
 * Drawing, BPMN and Spreadsheet onto the shared embed card is UI only. The
 * Markdown each embed writes must not change — before or after the card
 * is rendered, used (toolbar, split editor opened and cancelled) and
 * destroyed.
 */

jest.mock("mermaid", () => ({
  __esModule: true,
  default: {
    initialize: jest.fn(),
    parse: jest.fn().mockResolvedValue(true),
    render: jest.fn().mockResolvedValue({ svg: "<svg></svg>" }),
  },
}));
jest.mock("../../webview/extensions/contentRenderers/ironCalcEmbed", () => ({
  mountIronCalcEmbed: () => ({ flush: jest.fn(), destroy: jest.fn() }),
}));

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import {
  LinkedContentNode,
  LinkedContentTableNode,
} from "../../webview/extensions/LinkedContentNode";
import { LinkedContentExternalParser } from "../../webview/extensions/linkedContentExternalParser";
import { Mermaid } from "../../webview/extensions/mermaid";
import { appendFlowPreview, BPMN_STUB } from "../../webview/extensions/bpmn";

import "../../webview/extensions/contentRenderers/spreadsheetRenderer";
import "../../webview/extensions/contentRenderers/excalidrawRenderer";
import "../../webview/extensions/contentRenderers/bpmnRenderer";

const DRAWING = JSON.stringify({
  type: "excalidraw",
  version: 2,
  elements: [{ id: "a", type: "rectangle" }],
  files: {},
  __svgPreview: '<svg width="40"></svg>',
});

const BPMN = appendFlowPreview(BPMN_STUB, '<svg width="40"></svg>');

const BLOCKS = {
  mermaid:
    "```mermaid\ngraph TD\n    A[Start] --> B{Ok?}\n    B -->|yes| C\n```",
  mermaidEmpty: "```mermaid\n\n```",
  drawing: "```drawing\n" + DRAWING + "\n```",
  bpmn: "```bpmn\n" + BPMN + "\n```",
  spreadsheet: "```spreadsheet\npath: ./budget.xlsx\nname: Budget\n```",
  csv: "```spreadsheet\npath: ./data.csv\nname: Data\n```",
  externalDrawing: "![Plan](./plan.excalidraw)",
};

const DOC = [
  "# Embeds",
  BLOCKS.mermaid,
  "Text between.",
  BLOCKS.drawing,
  BLOCKS.bpmn,
  BLOCKS.spreadsheet,
  BLOCKS.csv,
  BLOCKS.externalDrawing,
  "Last paragraph.",
].join("\n\n");

function createEditor(): Editor {
  const element = document.createElement("div");
  document.body.appendChild(element);
  return new Editor({
    element,
    extensions: [
      LinkedContentExternalParser,
      LinkedContentNode,
      LinkedContentTableNode,
      Mermaid,
      StarterKit.configure({ codeBlock: false }),
      Markdown.configure({ markedOptions: { gfm: true, breaks: true } }),
    ],
  });
}

async function flush(): Promise<void> {
  for (let i = 0; i < 8; i++) await Promise.resolve();
}

let editor: Editor;

beforeAll(() => {
  (window as unknown as { vscode: unknown }).vscode = {
    postMessage: jest.fn(),
    getState: jest.fn(),
    setState: jest.fn(),
  };
});

afterEach(() => {
  editor?.destroy();
  document.body.innerHTML = "";
});

describe("embed card round-trip", () => {
  it("renders every embed as a shared card", async () => {
    editor = createEditor();
    editor.commands.setContent(DOC, { contentType: "markdown" });
    await flush();
    const types = Array.from(
      editor.view.dom.querySelectorAll<HTMLElement>(".ui-embed-card"),
    ).map((c) => c.dataset.embedType);
    // External files are loaded lazily; the inline embeds render at once.
    expect(types).toEqual(
      expect.arrayContaining(["mermaid", "drawing", "bpmn"]),
    );
  });

  it.each(Object.entries(BLOCKS))(
    "%s writes exactly the same Markdown",
    async (_name, block) => {
      editor = createEditor();
      editor.commands.setContent(block, { contentType: "markdown" });
      await flush();
      expect(editor.getMarkdown().trim()).toBe(block);
    },
  );

  it("a whole document round-trips unchanged and is stable", async () => {
    editor = createEditor();
    editor.commands.setContent(DOC, { contentType: "markdown" });
    await flush();
    const first = editor.getMarkdown();
    for (const block of Object.values(BLOCKS).filter(
      (b) => b !== BLOCKS.mermaidEmpty,
    )) {
      expect(first).toContain(block);
    }
    editor.commands.setContent(first, { contentType: "markdown" });
    await flush();
    expect(editor.getMarkdown()).toBe(first);
  });

  it("opening and cancelling the Mermaid split editor changes nothing", async () => {
    editor = createEditor();
    editor.commands.setContent(DOC, { contentType: "markdown" });
    await flush();
    const before = editor.getMarkdown();

    const card = editor.view.dom.querySelector<HTMLElement>(
      ".mermaid-split-wrapper",
    )!;
    // Spec 170: the split editor opens from More → Edit inline.
    card.querySelector<HTMLButtonElement>('[data-action="more"]')!.click();
    document
      .querySelector<HTMLElement>('.ui-menu [data-id="edit-inline"]')!
      .click();
    const ta = card.querySelector<HTMLTextAreaElement>("textarea")!;
    ta.value = "graph LR\n  X-->Y";
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    Array.from(card.querySelectorAll("button"))
      .find((b) => b.textContent?.trim() === "Cancel")!
      .click();
    await flush();

    expect(editor.getMarkdown()).toBe(before);
  });

  it("Apply to note with unchanged source writes nothing", async () => {
    editor = createEditor();
    editor.commands.setContent(BLOCKS.mermaid, { contentType: "markdown" });
    await flush();
    const before = editor.getMarkdown();
    const docBefore = editor.state.doc;
    const card = editor.view.dom.querySelector<HTMLElement>(
      ".mermaid-split-wrapper",
    )!;
    // Spec 170: the split editor opens from More → Edit inline.
    card.querySelector<HTMLButtonElement>('[data-action="more"]')!.click();
    document
      .querySelector<HTMLElement>('.ui-menu [data-id="edit-inline"]')!
      .click();
    Array.from(card.querySelectorAll("button"))
      .find((b) => b.textContent?.trim() === "Apply to note")!
      .click();
    await flush();
    expect(editor.state.doc.eq(docBefore)).toBe(true);
    expect(editor.getMarkdown()).toBe(before);
  });
});
