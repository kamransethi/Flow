/** @jest-environment jsdom */

/**
 * "Drop to link" hint on linked-content blocks (spec 127 L5): shown while a
 * file from the Explorer is dragged over a block in File mode, gone on
 * dragleave and drop. Dropping itself is untouched (fileLinkDrop links it).
 */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import {
  LINK_DROP_CLASS,
  attachLinkDropHint,
  isFileLinkDrag,
  linkDropHintText,
} from "../../webview/extensions/linkedContentDropHint";
import {
  LinkedContentNode,
  LinkedContentTableNode,
} from "../../webview/extensions/LinkedContentNode";
import { registerRenderer } from "../../webview/extensions/contentRenderers";
import type { ContentRenderer } from "../../webview/extensions/contentRenderers/types";
import { createRendererCard } from "../../webview/extensions/contentRenderers/rendererCard";
import { disposeEmbedCards } from "../../webview/core/uiDomEmbedCard";
import { resetExternalResourceBrokerForTests } from "../../webview/core/externalResourceBroker";
import { resetExternalDraftsForTests } from "../../webview/core/pendingExternalWrites";
import { MessageType } from "../../shared/messageTypes";

/** A DragEvent stand-in: jsdom has no DataTransfer or DragEvent. */
function drag(
  target: Element,
  type: "dragenter" | "dragover" | "dragleave" | "drop",
  types: string[] = ["resourceurls", "text/uri-list"],
): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", {
    value: { types, getData: () => "" },
  });
  target.dispatchEvent(event);
  return event;
}

const hint = (root: ParentNode) =>
  root.querySelector(".linked-content-drop-hint");

describe("drop-hint model", () => {
  it("recognises Explorer and file-URI drags, not plain text or images", () => {
    const dt = (types: string[]) => ({ types }) as unknown as DataTransfer;
    expect(isFileLinkDrag(dt(["resourceurls"]))).toBe(true);
    expect(isFileLinkDrag(dt(["text/uri-list"]))).toBe(true);
    expect(isFileLinkDrag(dt(["text/plain"]))).toBe(false);
    expect(isFileLinkDrag(null)).toBe(false);
  });

  it("names the block type in sentence case, keeping acronyms", () => {
    expect(linkDropHintText("Drawing")).toBe("Drop to link drawing");
    expect(linkDropHintText("BPMN Process")).toBe("Drop to link BPMN process");
    expect(linkDropHintText("Spreadsheet")).toBe("Drop to link spreadsheet");
  });
});

describe("attachLinkDropHint", () => {
  let target: HTMLElement;
  let enabled: boolean;
  let detach: () => void;

  beforeEach(() => {
    document.body.innerHTML = "";
    target = document.body.appendChild(document.createElement("div"));
    target.appendChild(document.createElement("span"));
    enabled = true;
    detach = attachLinkDropHint(target, {
      label: () => "Drawing",
      enabled: () => enabled,
    });
  });
  afterEach(() => detach());

  it("shows a dashed-outline state and the label on dragenter", () => {
    drag(target, "dragenter");
    expect(target.classList.contains(LINK_DROP_CLASS)).toBe(true);
    expect(hint(target)?.textContent).toBe("Drop to link drawing");
  });

  it("survives entering a child, and clears when the drag leaves the block", () => {
    drag(target, "dragenter");
    drag(target.firstElementChild!, "dragenter");
    drag(target, "dragleave");
    expect(target.classList.contains(LINK_DROP_CLASS)).toBe(true);
    drag(target.firstElementChild!, "dragleave");
    expect(target.classList.contains(LINK_DROP_CLASS)).toBe(false);
    expect(hint(target)).toBeNull();
  });

  it("clears on drop and lets the drop through to the editor", () => {
    drag(target, "dragenter");
    const parentDrop = jest.fn();
    document.body.addEventListener("drop", parentDrop);
    const drop = drag(target, "drop");
    expect(target.classList.contains(LINK_DROP_CLASS)).toBe(false);
    expect(hint(target)).toBeNull();
    expect(parentDrop).toHaveBeenCalled();
    expect(drop.defaultPrevented).toBe(false);
    document.body.removeEventListener("drop", parentDrop);
  });

  it("stays hidden outside File mode", () => {
    enabled = false;
    drag(target, "dragenter");
    expect(target.classList.contains(LINK_DROP_CLASS)).toBe(false);
    expect(hint(target)).toBeNull();
  });

  it("stays hidden for a drag that is not a file", () => {
    drag(target, "dragenter", ["text/plain"]);
    expect(hint(target)).toBeNull();
  });

  it("detach removes the listeners and any hint", () => {
    drag(target, "dragenter");
    detach();
    expect(hint(target)).toBeNull();
    drag(target, "dragenter");
    expect(hint(target)).toBeNull();
  });
});

describe("linked-content block", () => {
  const renderer: ContentRenderer = {
    format: "hintdrawing",
    label: "Drawing",
    fileExtension: ".hintdrawing",
    parseContent: (raw: string) => raw,
    renderPreview: (content, _filePath, context) => {
      const card = createRendererCard({
        type: "drawing",
        label: "Drawing",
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
    extractSavedContent: () => "",
    serializeContent: (d) => String(d ?? ""),
    defaultFilename: (docName, i) => `${docName}-${i}.hintdrawing`,
    stub: "",
  };
  registerRenderer(renderer);

  let editor: Editor;
  afterEach(() => {
    editor?.destroy();
    resetExternalResourceBrokerForTests();
    resetExternalDraftsForTests();
  });

  function mount(mode: "inline" | "external"): HTMLElement {
    document.body.innerHTML = "";
    editor = new Editor({
      element: document.body.appendChild(document.createElement("div")),
      extensions: [StarterKit, LinkedContentNode, LinkedContentTableNode],
      content: {
        type: "doc",
        content: [
          {
            type: "linkedContent",
            attrs: {
              format: "hintdrawing",
              mode,
              filePath: mode === "external" ? "art.hintdrawing" : null,
              name: mode === "external" ? "Art" : null,
            },
            content:
              mode === "inline" ? [{ type: "text", text: "DATA" }] : undefined,
          },
        ],
      },
    });
    return document.querySelector<HTMLElement>(".drawing-block-wrapper")!;
  }

  it("shows the hint inside a File-mode block and removes it on dragleave", () => {
    const block = mount("external");
    drag(block, "dragenter");
    expect(block.classList.contains(LINK_DROP_CLASS)).toBe(true);
    expect(hint(block)?.textContent).toBe("Drop to link drawing");
    drag(block, "dragleave");
    expect(hint(block)).toBeNull();
  });

  it("shows nothing on an inline block", () => {
    const block = mount("inline");
    drag(block, "dragenter");
    expect(hint(block)).toBeNull();
  });
});
