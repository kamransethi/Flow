/** @jest-environment jsdom */

/**
 * Spec 139, acceptance 13 to 19 and the wikilink part of 22: the link popover
 * shows the target, keeps focus in the editor, offers Open / Edit / Copy /
 * Remove link, and follows the caret for keyboard users. Black-box: a real
 * editor with the production `linkHandling` feature, driven by DOM events.
 *
 * `linkPopover.test.ts` still pins the old "Navigate" order; the implementer
 * updates it to the new action order (see the spec's test plan).
 */

import { Editor, Node as TiptapNode } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { MessageType } from "../../../shared/messageTypes";
import {
  featureRegistry,
  type FeatureInitContext,
} from "../../../webview/core/featureRegistry";
import "../../../webview/features/linkHandling";
import {
  removeLinkPopover,
  showWikilinkEditDialog,
  createWikilinkClickHandler,
} from "../../../webview/features/linkPopover";

import { installDialogPolyfill } from "../../helpers/dialogPolyfill";

installDialogPolyfill();

jest.mock("../../../webview/core/linkDialog", () => ({
  showLinkDialog: jest.fn(),
}));

const Wikilink = TiptapNode.create({
  name: "wikilink",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes() {
    return {
      identifier: { default: "" },
      alias: { default: "" },
      broken: { default: false },
      embedded: { default: false },
    };
  },
  parseHTML() {
    return [{ tag: "span[data-wikilink]" }];
  },
  renderHTML({ node }) {
    return [
      "span",
      { "data-wikilink": "", class: "wikilink" },
      `[[${node.attrs.identifier}]]`,
    ];
  },
});

const HREF = "https://example.com/some/very/long/path/to/the/docs/page.html";
const HTML = `<p>See <a href="${HREF}">the docs</a> now and more text</p>`;

let editor: Editor;
let cleanups: Array<() => void>;
let postMessage: jest.Mock;
let writeText: jest.Mock;

function make(html = HTML, extra: TiptapNode[] = []): void {
  editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [
      StarterKit.configure({
        link: {
          openOnClick: false,
          HTMLAttributes: { class: "markdown-link" },
        },
      }),
      ...extra,
    ],
    content: html,
  });
  postMessage = jest.fn();
  const ctx = {
    vscode: { postMessage },
    setState: jest.fn(),
    getEditor: () => editor,
    immediateUpdate: jest.fn(),
  } as unknown as FeatureInitContext;
  cleanups = featureRegistry.initAll(editor, ctx);
  editor.view.dom.focus();
}

const link = (): HTMLAnchorElement =>
  editor.view.dom.querySelector<HTMLAnchorElement>("a.markdown-link")!;

const popover = (): HTMLElement | null =>
  document.getElementById("link-popover");

const actionLabels = (): string[] =>
  Array.from(popover()!.querySelectorAll("button")).map(
    (b) => b.textContent?.trim() ?? "",
  );

const button = (label: RegExp): HTMLButtonElement =>
  Array.from(popover()!.querySelectorAll("button")).find((b) =>
    label.test(b.textContent ?? ""),
  )!;

function click(el: Element, init: MouseEventInit = {}): MouseEvent {
  const event = new MouseEvent("click", {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  el.dispatchEvent(event);
  return event;
}

/** Puts the caret inside the link text, as a mousedown would. */
function caretInLink(): void {
  let pos = -1;
  editor.state.doc.descendants((node, p) => {
    if (node.isText && node.marks.some((m) => m.type.name === "link")) {
      pos = p + 2;
    }
  });
  editor.commands.setTextSelection(pos);
}

const hasLinkMark = (): boolean => {
  let found = false;
  editor.state.doc.descendants((node) => {
    if (node.marks.some((m) => m.type.name === "link")) found = true;
  });
  return found;
};

// jsdom lacks Range geometry, which ProseMirror uses to scroll the caret.
beforeAll(() => {
  const empty = {
    length: 0,
    item: () => null,
    [Symbol.iterator]: [][Symbol.iterator],
  };
  Range.prototype.getClientRects = () => empty as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
});

beforeEach(() => {
  document.body.innerHTML = "";
  writeText = jest.fn(() => Promise.resolve());
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
});

afterEach(() => {
  removeLinkPopover();
  cleanups?.forEach((fn) => fn());
  editor?.destroy();
  jest.useRealTimers();
});

describe("AC13 and AC14: clicking a link", () => {
  it("a plain click is not default-prevented and still propagates", () => {
    make();
    const seen = jest.fn();
    document.addEventListener("click", seen);
    const event = click(link());
    document.removeEventListener("click", seen);
    expect(event.defaultPrevented).toBe(false);
    expect(seen).toHaveBeenCalled();
  });

  it("a plain click keeps focus in the editor, not in the popover", async () => {
    make();
    caretInLink();
    click(link());
    await new Promise((r) => setTimeout(r, 50));
    expect(popover()).not.toBeNull();
    expect(popover()!.contains(document.activeElement)).toBe(false);
    expect(editor.view.dom.contains(document.activeElement)).toBe(true);
  });

  it("Cmd-click and Ctrl-click open the target and show no popover", () => {
    make();
    click(link(), { metaKey: true });
    click(link(), { ctrlKey: true });
    expect(popover()).toBeNull();
    const opens = postMessage.mock.calls.filter(
      ([m]) => m.type === MessageType.OPEN_EXTERNAL_LINK && m.url === HREF,
    );
    expect(opens).toHaveLength(2);
  });
});

describe("AC15: the popover shows the target", () => {
  it("shows the target with a type icon and the full value in a title", () => {
    make();
    caretInLink();
    click(link());
    const pop = popover()!;
    expect(pop.querySelector("[title]")?.getAttribute("title")).toBe(HREF);
    expect(pop.textContent).toContain("example.com");
    expect(pop.querySelector('[class*="icon"], svg, .codicon')).not.toBeNull();
  });

  it("shows the wiki target for a wikilink", () => {
    make("<p>Hi</p>", [Wikilink]);
    const node = editor.schema.nodes.wikilink.create({ identifier: "my-note" });
    const el = document.body.appendChild(document.createElement("span"));
    createWikilinkClickHandler(
      "my-note",
      () => 1,
      node,
      editor.view,
      jest.fn(),
    )({
      metaKey: false,
      ctrlKey: false,
      preventDefault: jest.fn(),
      stopPropagation: jest.fn(),
      currentTarget: el,
    } as unknown as MouseEvent);
    expect(popover()!.textContent).toContain("my-note");
  });

  it("shows a file-not-found state and the broken-link actions for a broken wikilink", () => {
    make("<p>Hi</p>", [Wikilink]);
    const node = editor.schema.nodes.wikilink.create({
      identifier: "missing-note",
      broken: true,
    });
    const el = document.body.appendChild(document.createElement("span"));
    createWikilinkClickHandler(
      "missing-note",
      () => 1,
      node,
      editor.view,
      jest.fn(),
    )({
      metaKey: false,
      ctrlKey: false,
      preventDefault: jest.fn(),
      stopPropagation: jest.fn(),
      currentTarget: el,
    } as unknown as MouseEvent);
    expect(popover()!.textContent).toMatch(/not found/i);
    expect(actionLabels()).toEqual([
      "Create note",
      "Edit",
      "Convert to Markdown link",
      "Remove link",
    ]);
  });
});

describe("AC16: actions and their order", () => {
  it("offers Open, Edit, Copy, a divider, then Remove link in danger style", () => {
    make();
    caretInLink();
    click(link());
    expect(actionLabels()).toEqual([
      "Open",
      "Open to side",
      "Edit",
      "Copy",
      "Remove link",
    ]);
    const remove = button(/Remove link/);
    expect(remove.classList.contains("ui-button-danger")).toBe(true);
    expect(remove.querySelector(".phosphor-icon")).not.toBeNull();
    const divider = popover()!.querySelector('[role="separator"]')!;
    expect(divider).not.toBeNull();
    const copy = button(/Copy/);
    expect(
      copy.compareDocumentPosition(divider) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      divider.compareDocumentPosition(remove) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("Open navigates to the target", () => {
    make();
    caretInLink();
    click(link());
    button(/^Open/).click();
    expect(
      postMessage.mock.calls.some(
        ([m]) => m.type === MessageType.OPEN_EXTERNAL_LINK && m.url === HREF,
      ),
    ).toBe(true);
  });
});

describe("AC17: Copy", () => {
  it("copies the target, reads Copied for 1.5 s and keeps the popover open", () => {
    jest.useFakeTimers();
    make();
    caretInLink();
    click(link());
    button(/Copy/).click();
    expect(writeText).toHaveBeenCalledWith(HREF);
    expect(popover()).not.toBeNull();
    expect(button(/Copied/)).toBeDefined();
    jest.advanceTimersByTime(1400);
    expect(button(/Copied/)).toBeDefined();
    jest.advanceTimersByTime(200);
    expect(popover()!.textContent).not.toContain("Copied");
    expect(popover()).not.toBeNull();
  });
});

describe("AC18: Remove link", () => {
  it("keeps the text, drops the mark, and one undo restores the link", () => {
    make();
    caretInLink();
    click(link());
    button(/Remove link/).click();
    expect(editor.getText()).toBe("See the docs now and more text");
    expect(hasLinkMark()).toBe(false);
    expect(popover()).toBeNull();

    editor.commands.undo();
    expect(hasLinkMark()).toBe(true);
    expect(editor.getText()).toBe("See the docs now and more text");
  });
});

describe("AC19: the popover follows the caret for keyboard users", () => {
  it("appears after 300 ms without taking focus", () => {
    jest.useFakeTimers();
    make();
    editor.commands.setTextSelection(2);
    jest.advanceTimersByTime(500);
    expect(popover()).toBeNull();

    caretInLink();
    jest.advanceTimersByTime(250);
    expect(popover()).toBeNull();
    jest.advanceTimersByTime(100);
    expect(popover()).not.toBeNull();
    jest.runOnlyPendingTimers();
    expect(popover()!.contains(document.activeElement)).toBe(false);
  });

  it("Alt+ArrowDown focuses the first action and Escape returns to the caret", async () => {
    jest.useFakeTimers();
    make();
    caretInLink();
    jest.advanceTimersByTime(400);
    editor.view.dom.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        altKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    jest.runOnlyPendingTimers();
    expect(document.activeElement).toBe(popover()!.querySelector("button"));

    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      }),
    );
    jest.runOnlyPendingTimers();
    expect(popover()).toBeNull();
    expect(editor.view.dom.contains(document.activeElement)).toBe(true);
  });

  it("typing hides it", () => {
    jest.useFakeTimers();
    make();
    caretInLink();
    jest.advanceTimersByTime(400);
    expect(popover()).not.toBeNull();
    editor.commands.insertContent("x");
    jest.advanceTimersByTime(50);
    expect(popover()).toBeNull();
  });
});

describe("AC22: wikilink removal wording", () => {
  it("the wikilink dialog's destructive action reads Remove link", () => {
    make("<p>Hi</p>", [Wikilink]);
    const node = editor.schema.nodes.wikilink.create({ identifier: "a-note" });
    showWikilinkEditDialog(editor.view, 1, node);
    const remove = document.getElementById("wikilink-remove-btn")!;
    expect(remove.textContent?.trim()).toBe("Remove link");
  });
});
