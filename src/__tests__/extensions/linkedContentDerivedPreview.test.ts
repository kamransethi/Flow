/** @jest-environment jsdom */

/**
 * Opening a document must not dirty it. A linked .excalidraw file without a
 * stored __svgPreview gets a host-generated preview on load; that preview is
 * a cache for the card, not an edit, so it must not be staged as a pending
 * write of the linked file (which lit Save and badged every card "Unsaved").
 */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import {
  LinkedContentNode,
  LinkedContentTableNode,
} from "../../webview/extensions/LinkedContentNode";
import "../../webview/extensions/contentRenderers/excalidrawRenderer";
import "../../webview/extensions/contentRenderers/bpmnRenderer";
import "../../webview/extensions/contentRenderers/dmnRenderer";
import { MessageType } from "../../shared/messageTypes";
import { resetExternalResourceBrokerForTests } from "../../webview/core/externalResourceBroker";
import {
  hasDirtyExternalDrafts,
  resetExternalDraftsForTests,
} from "../../webview/core/pendingExternalWrites";
import { installDialogPolyfill } from "../helpers/dialogPolyfill";

installDialogPolyfill();

const flush = () => new Promise<void>((r) => setTimeout(r, 0));

const DRAWING = JSON.stringify({
  type: "excalidraw",
  version: 2,
  elements: [
    { id: "r", type: "rectangle", x: 0, y: 0, width: 100, height: 50 },
  ],
  appState: { viewBackgroundColor: "#ffffff" },
  files: {},
});
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 70" width="120" height="70"><rect width="100" height="50"/></svg>';

function captureNext(eventName: string): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    window.addEventListener(
      eventName,
      ((e: CustomEvent) => resolve(e.detail)) as EventListener,
      { once: true },
    );
  });
}

function post(data: Record<string, unknown>) {
  window.dispatchEvent(new MessageEvent("message", { data }));
}

describe("LinkedContentNode — derived preview of a linked file", () => {
  afterEach(() => {
    resetExternalResourceBrokerForTests();
    resetExternalDraftsForTests();
  });

  it("shows the generated preview without staging a write", async () => {
    const read = captureNext("linkedContent:readFile");
    const preview = captureNext("linkedContent:generateExcalidrawPreview");
    const editor = new Editor({
      extensions: [
        StarterKit.configure({ undoRedo: false }),
        LinkedContentNode,
        LinkedContentTableNode,
        Markdown.configure({ markedOptions: { gfm: true, breaks: true } }),
      ],
      content: {
        type: "doc",
        content: [
          {
            type: "linkedContent",
            attrs: {
              format: "drawing",
              mode: "external",
              filePath: "assets/a.excalidraw",
              name: "A",
            },
          },
        ],
      },
    });

    const { requestId } = await read;
    post({
      type: MessageType.LINKED_FILE_READ,
      filePath: "assets/a.excalidraw",
      requestId,
      content: DRAWING,
      revision: "r1",
    });
    const req = await preview;
    post({
      type: MessageType.EXCALIDRAW_PREVIEW_GENERATED,
      requestId: req.requestId,
      svg: SVG,
    });
    await flush();

    expect(
      editor.view.dom.querySelector(".drawing-block-svg-preview svg"),
    ).not.toBeNull();
    expect(hasDirtyExternalDrafts()).toBe(false);
    editor.destroy();
  });

  it("caches an inline drawing's generated preview without changing the document", async () => {
    const preview = captureNext("linkedContent:generateExcalidrawPreview");
    const editor = new Editor({
      extensions: [
        StarterKit.configure({ undoRedo: false }),
        LinkedContentNode,
        LinkedContentTableNode,
        Markdown.configure({ markedOptions: { gfm: true, breaks: true } }),
      ],
      content: {
        type: "doc",
        content: [
          {
            type: "linkedContent",
            attrs: {
              format: "drawing",
              mode: "inline",
              filePath: null,
              name: null,
            },
            content: [{ type: "text", text: DRAWING }],
          },
        ],
      },
    });
    const markdownBefore = editor.getMarkdown();
    let updates = 0;
    const onUpdate = () => {
      updates += 1;
    };
    editor.on("update", onUpdate);

    const req = await preview;
    post({
      type: MessageType.EXCALIDRAW_PREVIEW_GENERATED,
      requestId: req.requestId,
      svg: SVG,
    });
    await flush();

    expect(
      editor.view.dom.querySelector(".drawing-block-svg-preview svg"),
    ).not.toBeNull();
    expect(updates).toBe(0);
    expect(editor.getMarkdown()).toBe(markdownBefore);
    expect(markdownBefore).not.toContain("__svgPreview");
    editor.off("update", onUpdate);
    editor.destroy();
  });

  it("invalidates an inline BPMN preview cache when the source changes", async () => {
    const XML = "<bpmn:definitions id='one'/>";
    const preview = captureNext("linkedContent:generateBpmnPreview");
    const editor = new Editor({
      extensions: [
        StarterKit.configure({ undoRedo: false }),
        LinkedContentNode,
        LinkedContentTableNode,
        Markdown.configure({ markedOptions: { gfm: true, breaks: true } }),
      ],
      content: {
        type: "doc",
        content: [
          {
            type: "linkedContent",
            attrs: {
              format: "bpmn",
              mode: "inline",
              filePath: null,
              name: null,
            },
            content: [{ type: "text", text: XML }],
          },
        ],
      },
    });
    const first = await preview;
    expect(first.format).toBe("bpmn");
    expect(first.content).toBe(XML);
    post({
      type: MessageType.MODELER_PREVIEW_GENERATED,
      format: "bpmn",
      requestId: first.requestId,
      svg: '<svg id="first"></svg>',
    });
    await flush();
    expect(
      editor.view.dom
        .querySelector(".bpmn-block-svg-preview svg")
        ?.getAttribute("id"),
    ).toBe("first");
    expect(editor.getMarkdown()).not.toContain("flow-preview");

    const XML2 = "<bpmn:definitions id='two'/>";
    const nextPreview = captureNext("linkedContent:generateBpmnPreview");
    const node = editor.state.doc.firstChild!;
    editor.view.dispatch(
      editor.state.tr.replaceWith(
        1,
        1 + node.content.size,
        editor.schema.text(XML2),
      ),
    );
    expect(
      editor.view.dom.querySelector(".bpmn-block-svg-preview svg"),
    ).toBeNull();
    const second = await nextPreview;
    expect(second.format).toBe("bpmn");
    expect(second.content).toBe(XML2);
    post({
      type: MessageType.MODELER_PREVIEW_GENERATED,
      format: "bpmn",
      requestId: second.requestId,
      svg: '<svg id="second"></svg>',
    });
    await flush();
    expect(
      editor.view.dom
        .querySelector(".bpmn-block-svg-preview svg")
        ?.getAttribute("id"),
    ).toBe("second");
    expect(editor.getMarkdown()).toContain(XML2);
    expect(editor.getMarkdown()).not.toContain("flow-preview");
    editor.destroy();
  });

  it("requests and applies an inline DMN preview through format dmn", async () => {
    const XML = "<definitions id='one'/>";
    const preview = captureNext("linkedContent:generateDmnPreview");
    const editor = new Editor({
      extensions: [
        StarterKit.configure({ undoRedo: false }),
        LinkedContentNode,
        LinkedContentTableNode,
        Markdown.configure({ markedOptions: { gfm: true, breaks: true } }),
      ],
      content: {
        type: "doc",
        content: [
          {
            type: "linkedContent",
            attrs: {
              format: "dmn",
              mode: "inline",
              filePath: null,
              name: null,
            },
            content: [{ type: "text", text: XML }],
          },
        ],
      },
    });
    const request = await preview;
    expect(request.format).toBe("dmn");
    expect(request.content).toBe(XML);
    post({
      type: MessageType.MODELER_PREVIEW_GENERATED,
      format: "dmn",
      requestId: request.requestId,
      svg: '<svg xmlns="http://www.w3.org/2000/svg" id="dmn-first"></svg>',
    });
    await flush();
    expect(
      editor.view.dom
        .querySelector(".dmn-block-svg-preview svg")
        ?.getAttribute("id"),
    ).toBe("dmn-first");
    expect(editor.getMarkdown()).not.toContain("flow-preview");
    editor.destroy();
  });
});
