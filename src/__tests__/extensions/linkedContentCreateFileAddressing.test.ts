/** @jest-environment jsdom */

/**
 * LINKED_FILE_CREATED must only be acted on by the node that asked for the
 * file. It used to be an unaddressed broadcast, so an unrelated inline node
 * would adopt someone else's new file — which is how "Convert to Drawing"
 * lost the drawing: the Mermaid backup .mmd was claimed by the freshly
 * inserted inline drawing node, which then deleted its own content.
 */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import {
  LinkedContentNode,
  LinkedContentTableNode,
} from "../../webview/extensions/LinkedContentNode";
import { registerRenderer } from "../../webview/extensions/contentRenderers";
import type { ContentRenderer } from "../../webview/extensions/contentRenderers/types";
import { MessageType } from "../../shared/messageTypes";
import { resetExternalResourceBrokerForTests } from "../../webview/core/externalResourceBroker";
import { resetExternalDraftsForTests } from "../../webview/core/pendingExternalWrites";
import { createRendererCard } from "../../webview/extensions/contentRenderers/rendererCard";
import { disposeEmbedCards } from "../../webview/core/uiDomEmbedCard";
import { installDialogPolyfill } from "../helpers/dialogPolyfill";

installDialogPolyfill();

const flush = () => new Promise<void>((r) => setTimeout(r, 0));

const testDrawingRenderer: ContentRenderer = {
  format: "testdrawing",
  fileExtension: ".testdrawing",
  parseContent: (raw: string) => raw,
  renderPreview: (content: unknown, _filePath, context) => {
    const card = createRendererCard({
      type: "drawing",
      label: "Test drawing",
      openEditorLabel: "Open editor",
      context,
    });
    const el = document.createElement("div");
    el.textContent = String(content ?? "");
    card.showPreview(el);
    return card.root;
  },
  disposePreview: disposeEmbedCards,
  openEditor: () => {},
  onSaved: MessageType.EXCALIDRAW_SAVED,
  extractSavedContent: (msg) => (msg.snapshot as string) ?? "",
  serializeContent: (d) => String(d ?? ""),
  defaultFilename: (docName, i) => `${docName}-${i}.testdrawing`,
  stub: "",
};
registerRenderer(testDrawingRenderer);

function makeEditor() {
  return new Editor({
    extensions: [
      StarterKit.configure({ undoRedo: false }),
      LinkedContentNode,
      LinkedContentTableNode,
      Markdown.configure({ markedOptions: { gfm: true, breaks: true } }),
    ],
    content: "<p></p>",
  });
}

function insertInlineDrawing(editor: Editor) {
  editor.commands.insertContent({
    type: "linkedContent",
    attrs: {
      format: "testdrawing",
      mode: "inline",
      filePath: null,
      name: null,
    },
    content: [{ type: "text", text: "DRAWING-JSON" }],
  });
}

function firstLinkedContentNode(editor: Editor) {
  let found: { attrs: Record<string, unknown>; textContent: string } | null =
    null;
  editor.state.doc.descendants((n) => {
    if (!found && n.type.name === "linkedContent") {
      found = n as never;
    }
    return !found;
  });
  return found!;
}

describe("LinkedContentNode — LINKED_FILE_CREATED addressing", () => {
  afterEach(() => {
    resetExternalResourceBrokerForTests();
    resetExternalDraftsForTests();
    jest.restoreAllMocks();
  });

  it("ignores a LINKED_FILE_CREATED it did not request", () => {
    const editor = makeEditor();
    insertInlineDrawing(editor);

    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.LINKED_FILE_CREATED,
          requestId: "a-different-nodes-request",
          filePath: "./doc-mermaid-123.mmd",
        },
      }),
    );

    const node = firstLinkedContentNode(editor);
    expect(node.attrs.mode).toBe("inline");
    expect(node.attrs.filePath).toBeNull();
    expect(node.textContent).toBe("DRAWING-JSON");
    editor.destroy();
  });

  it("adopts the file when the requestId matches its own externalize request", async () => {
    const editor = makeEditor();
    insertInlineDrawing(editor);

    let createRequestId = "";
    window.addEventListener(
      "linkedContent:createFile",
      ((event: CustomEvent) => {
        createRequestId = event.detail.requestId;
      }) as EventListener,
      { once: true },
    );

    // ⋯ → Save to a file… asks for the name in a dialog.
    editor.view.dom
      .querySelector<HTMLButtonElement>('[data-action="more"]')!
      .click();
    document
      .querySelector<HTMLButtonElement>('.ui-menu [data-id="store-file"]')!
      .click();
    const input = document.querySelector<HTMLInputElement>(
      "#linked-content-filename-input",
    )!;
    expect(input.value).toBe("document-testdrawing-1.testdrawing");
    input.value = "my-drawing.testdrawing";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    document
      .querySelector<HTMLButtonElement>(".ui-dialog .ui-button-primary")!
      .click();
    await flush();

    expect(createRequestId).toBeTruthy();

    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.LINKED_FILE_CREATED,
          requestId: createRequestId,
          filePath: "./my-drawing.testdrawing",
        },
      }),
    );

    const node = firstLinkedContentNode(editor);
    expect(node.attrs.mode).toBe("external");
    expect(node.attrs.filePath).toBe("./my-drawing.testdrawing");
    expect(
      editor.view.dom.querySelector(".linked-content-file-chip")?.textContent,
    ).toBe("my-drawing.testdrawing");
    editor.destroy();
  });

  it("Store in this document brings the linked file's content back inline", () => {
    const editor = makeEditor();
    let readRequestId = "";
    window.addEventListener(
      "linkedContent:readFile",
      ((event: CustomEvent) => {
        readRequestId = event.detail.requestId;
      }) as EventListener,
      { once: true },
    );
    editor.commands.insertContent({
      type: "linkedContent",
      attrs: {
        format: "testdrawing",
        mode: "external",
        filePath: "./d.testdrawing",
        name: "d",
      },
    });
    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.LINKED_FILE_READ,
          filePath: "./d.testdrawing",
          content: "FROM-FILE",
          requestId: readRequestId,
        },
      }),
    );
    let checked = "";
    window.addEventListener(
      "linkedContent:checkRefs",
      ((event: CustomEvent) => {
        checked = event.detail.filePath;
      }) as EventListener,
      { once: true },
    );
    editor.view.dom
      .querySelector<HTMLButtonElement>('[data-action="more"]')!
      .click();
    document
      .querySelector<HTMLButtonElement>('.ui-menu [data-id="store-inline"]')!
      .click();
    expect(checked).toBe("./d.testdrawing");
    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.FILE_REFERENCES_RESULT,
          filePath: "./d.testdrawing",
          referencedBy: ["notes.md"],
        },
      }),
    );
    const node = firstLinkedContentNode(editor);
    expect(node.attrs.mode).toBe("inline");
    expect(node.attrs.filePath).toBeNull();
    expect(node.textContent).toBe("FROM-FILE");
    expect(editor.getMarkdown().trim()).toBe("```testdrawing\nFROM-FILE\n```");
    editor.destroy();
  });
});
