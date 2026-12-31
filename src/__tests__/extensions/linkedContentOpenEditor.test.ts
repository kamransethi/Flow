/** @jest-environment jsdom */

/**
 * Linked diagram cards: external files open the Flow file editor; inline
 * fences pass their fence location to the block editor (spec 275).
 */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { LinkedContentNode } from "../../webview/extensions/LinkedContentNode";
import "../../webview/extensions/contentRenderers/bpmnRenderer";
import { resetExternalResourceBrokerForTests } from "../../webview/core/externalResourceBroker";
import { resetExternalDraftsForTests } from "../../webview/core/pendingExternalWrites";
import { installDialogPolyfill } from "../helpers/dialogPolyfill";

installDialogPolyfill();

function makeEditor(content: unknown) {
  return new Editor({
    extensions: [
      StarterKit.configure({ undoRedo: false }),
      LinkedContentNode,
      Markdown.configure({ markedOptions: { gfm: true, breaks: true } }),
    ],
    content: content as never,
  });
}

function openButton(editor: Editor): HTMLButtonElement {
  const button = editor.view.dom.querySelector<HTMLButtonElement>(
    '.ui-embed-card-toolbar [data-action="open"]',
  );
  if (!button) throw new Error("no Open editor button");
  return button;
}

afterEach(() => {
  resetExternalResourceBrokerForTests();
  resetExternalDraftsForTests();
});

describe("LinkedContentNode open editor routing (spec 275)", () => {
  it("opens an external linked file in its file editor, not the block panel", () => {
    const opened: string[] = [];
    const blockEvents: string[] = [];
    const onFile = (e: Event) =>
      opened.push((e as CustomEvent<{ path: string }>).detail.path);
    const onBlock = () => blockEvents.push("block");
    window.addEventListener("linkedContent:openFile", onFile);
    window.addEventListener("diagram:open-bpmn", onBlock);
    const editor = makeEditor({
      type: "doc",
      content: [
        {
          type: "linkedContent",
          attrs: {
            format: "bpmn",
            mode: "external",
            filePath: "flows/order.bpmn",
            name: "Order",
          },
        },
      ],
    });
    openButton(editor).click();
    window.removeEventListener("linkedContent:openFile", onFile);
    window.removeEventListener("diagram:open-bpmn", onBlock);
    expect(opened).toEqual(["flows/order.bpmn"]);
    expect(blockEvents).toEqual([]);
    editor.destroy();
  });

  it("passes the same-format fence index and original body for inline blocks", () => {
    const events: Array<{ origin?: { index: number; body: string } }> = [];
    const onOpen = (e: Event) =>
      events.push(
        (e as CustomEvent<{ origin?: { index: number; body: string } }>).detail,
      );
    window.addEventListener("diagram:open-bpmn", onOpen);
    const editor = makeEditor({
      type: "doc",
      content: [
        {
          type: "linkedContent",
          attrs: { format: "bpmn", mode: "inline", filePath: null, name: null },
          content: [{ type: "text", text: "<first/>" }],
        },
        {
          type: "linkedContent",
          attrs: { format: "bpmn", mode: "inline", filePath: null, name: null },
          content: [{ type: "text", text: "<second/>" }],
        },
      ],
    });
    const buttons = editor.view.dom.querySelectorAll<HTMLButtonElement>(
      '.ui-embed-card-toolbar [data-action="open"]',
    );
    buttons[1].click();
    window.removeEventListener("diagram:open-bpmn", onOpen);
    expect(events).toHaveLength(1);
    expect(events[0].origin).toEqual({ index: 2, body: "<second/>" });
    editor.destroy();
  });

  it("counts only inline fences when external cards precede them", () => {
    const events: Array<{ origin?: { index: number; body: string } }> = [];
    const onOpen = (e: Event) =>
      events.push(
        (e as CustomEvent<{ origin?: { index: number; body: string } }>).detail,
      );
    window.addEventListener("diagram:open-bpmn", onOpen);
    const editor = makeEditor({
      type: "doc",
      content: [
        {
          type: "linkedContent",
          attrs: {
            format: "bpmn",
            mode: "external",
            filePath: "flows/order.bpmn",
            name: "Order",
          },
        },
        {
          type: "linkedContent",
          attrs: { format: "bpmn", mode: "inline", filePath: null, name: null },
          content: [{ type: "text", text: "<inline/>" }],
        },
      ],
    });
    const buttons = editor.view.dom.querySelectorAll<HTMLButtonElement>(
      '.ui-embed-card-toolbar [data-action="open"]',
    );
    buttons[1].click();
    window.removeEventListener("diagram:open-bpmn", onOpen);
    expect(events[0].origin).toEqual({ index: 1, body: "<inline/>" });
    editor.destroy();
  });

  it("sends the raw empty body for an empty inline fence", () => {
    const events: Array<{
      content?: string;
      origin?: { index: number; body: string };
    }> = [];
    const onOpen = (e: Event) =>
      events.push(
        (
          e as CustomEvent<{
            content?: string;
            origin?: { index: number; body: string };
          }>
        ).detail,
      );
    window.addEventListener("diagram:open-bpmn", onOpen);
    const editor = makeEditor({
      type: "doc",
      content: [
        {
          type: "linkedContent",
          attrs: { format: "bpmn", mode: "inline", filePath: null, name: null },
        },
      ],
    });
    openButton(editor).click();
    window.removeEventListener("diagram:open-bpmn", onOpen);
    expect(events[0].origin).toEqual({ index: 1, body: "" });
    expect(events[0].content).toContain("<bpmn:definitions");
    editor.destroy();
  });
});
