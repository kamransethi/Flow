/** @jest-environment jsdom */

/**
 * Pasting "Copy Path" / "Copy Relative Path" text inserts a link to the file;
 * Cmd/Ctrl+Shift+V and the context-menu "Paste" follow the same rules.
 */

const postMessage = jest.fn();

jest.mock("../../../webview/utils/vscodeApi", () => ({
  getVscodeApi: () => ({ postMessage }),
}));

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { MessageType } from "../../../shared/messageTypes";
import { setupClipboardHandlers } from "../../../webview/features/image/clipboardHandling";

let editor: Editor;
let teardown: () => void;
let sent: Array<{ type: string; requestId: string; paths: string[] }>;

type Link = { relativePath: string; text: string } | null;

// jsdom has no layout; ProseMirror's scroll-into-view needs these.
beforeAll(() => {
  const emptyRects = () => [] as unknown as DOMRectList;
  Range.prototype.getClientRects = emptyRects;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  Element.prototype.getClientRects = emptyRects;
});

beforeEach(() => {
  sent = [];
  (window as unknown as { vscode: unknown }).vscode = {
    postMessage: (msg: (typeof sent)[number]) => sent.push(msg),
  };
});

function setup(content = "<p>x</p>"): void {
  const element = document.createElement("div");
  document.body.appendChild(element);
  editor = new Editor({ element, extensions: [StarterKit], content });
  editor.commands.focus("end");
  teardown = setupClipboardHandlers(() => editor);
}

afterEach(() => {
  teardown();
  editor.destroy();
  document.body.innerHTML = "";
});

function paste(data: Record<string, string>): Event {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: {
      getData: (type: string) => data[type] ?? "",
      items: [],
      files: [],
      types: Object.keys(data),
    },
  });
  editor.view.dom.dispatchEvent(event);
  return event;
}

function reply(links: Link[]): void {
  const request = sent.find((m) => m.type === MessageType.RESOLVE_PASTED_PATHS);
  window.dispatchEvent(
    new MessageEvent("message", {
      data: {
        type: MessageType.PASTED_PATHS_RESOLVED,
        requestId: request?.requestId,
        links,
      },
    }),
  );
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("paste of a copied file path", () => {
  it("asks the host and inserts a link to the file", async () => {
    setup();
    const event = paste({ "text/plain": "docs/Report.pdf" });

    expect(event.defaultPrevented).toBe(true);
    expect(sent[0]).toMatchObject({
      type: MessageType.RESOLVE_PASTED_PATHS,
      paths: ["docs/Report.pdf"],
    });

    reply([{ relativePath: "./docs/Report.pdf", text: "Report (.pdf)" }]);
    await flush();

    expect(editor.getHTML()).toMatch(
      /<a [^>]*href="\.\/docs\/Report\.pdf"[^>]*>Report \(\.pdf\)<\/a>/,
    );
  });

  it("inserts a bullet list for several paths, leaving unresolved ones as text", async () => {
    setup();
    paste({ "text/plain": "a/one.md\nb/two.md" });

    reply([{ relativePath: "./a/one.md", text: "One (.md)" }, null]);
    await flush();

    const html = editor.getHTML();
    expect(html).toContain("<ul>");
    expect(html).toMatch(
      /<a [^>]*href="\.\/a\/one\.md"[^>]*>One \(\.md\)<\/a>/,
    );
    expect(html).toContain("b/two.md");
  });

  it("pastes the original text when nothing resolves to a file", async () => {
    setup();
    paste({ "text/plain": "notes/missing.md" });

    reply([null]);
    await flush();

    expect(editor.getText()).toContain("notes/missing.md");
    expect(editor.getHTML()).not.toContain("<a ");
  });

  it("does not ask the host for ordinary text", () => {
    setup();
    paste({ "text/plain": "just a sentence" });
    expect(sent).toEqual([]);
  });

  it("does not ask the host for rich (HTML) content", () => {
    setup();
    paste({
      "text/plain": "docs/Report.pdf",
      "text/html": "<b>docs/Report.pdf</b>",
    });
    expect(sent).toEqual([]);
  });

  it("pastes as plain text right after Cmd+Shift+V", () => {
    setup();
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "V", metaKey: true, shiftKey: true }),
    );
    paste({ "text/plain": "docs/Report.pdf" });
    expect(sent).toEqual([]);
  });

  it("inserts literal text inside a code block", () => {
    setup("<pre><code>x</code></pre>");
    editor.commands.setTextSelection(2);
    paste({ "text/plain": "docs/Report.pdf" });
    expect(sent).toEqual([]);
    expect(editor.state.doc.firstChild?.textContent).toBe("xdocs/Report.pdf");
  });
});
