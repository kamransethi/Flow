/** @jest-environment jsdom */
/**
 * Link Guardian marks (spec 155 US1): the editor marks exactly the links the
 * Link health report lists as broken, with decorations only (never saved).
 */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import Image from "@tiptap/extension-image";
import { Markdown } from "@tiptap/markdown";
import { MessageType } from "../../../shared/messageTypes";
import type {
  BrokenLinkEntry,
  LinkHealthDocumentReportPayload,
} from "../../../shared/payloads/linkHealthPayloads";
import {
  dispatchHostMessage,
  type HostMessageContext,
} from "../../../webview/core/hostMessageRouter";
import {
  MarkdownFileLinkNode,
  parseLinkMarkdownToken,
} from "../../../webview/extensions/MarkdownFileLinkNode";
import { WikilinkNode } from "../../../webview/extensions/WikilinkNode";
import { LinkGuardianMarks } from "../../../webview/extensions/linkGuardianMarks";
import { REASON_LABELS } from "../../../webview/utils/linkHealthLabels";

let editor: Editor;

function create(markdown: string): void {
  editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [
      StarterKit.configure({ link: false }),
      Markdown,
      Link.configure({ openOnClick: false }).extend({
        parseMarkdown: parseLinkMarkdownToken,
      }),
      MarkdownFileLinkNode,
      WikilinkNode,
      Image,
      LinkGuardianMarks,
    ],
    content: markdown,
    contentType: "markdown",
  });
}

function entry(
  rawTarget: string,
  lineNumber: number,
  extra: Partial<BrokenLinkEntry> = {},
): BrokenLinkEntry {
  return {
    sourcePath: "n.md",
    rawTarget,
    lineNumber,
    context: "",
    linkType: "markdown",
    reason: "missing-file",
    ...extra,
  };
}

function send(entries: BrokenLinkEntry[], ignored?: { pattern: string }): void {
  const payload: LinkHealthDocumentReportPayload = {
    entries,
    ambiguous: [],
    ...(ignored ? { ignored } : {}),
  };
  const ctx: HostMessageContext = {
    getEditor: () => editor,
    vscode: { postMessage: () => {} },
    getCurrentFrontmatter: () => null,
  };
  dispatchHostMessage(
    { type: MessageType.LINK_HEALTH_DOCUMENT_REPORT, ...payload },
    ctx,
  );
}

function marked(): HTMLElement[] {
  return Array.from(editor.view.dom.querySelectorAll(".link-guardian-broken"));
}

afterEach(() => {
  editor?.destroy();
  document.body.innerHTML = "";
});

describe("linkGuardianMarks", () => {
  it("marks nothing before the first report", () => {
    create("[a](/writing/quick-insert)");
    expect(marked()).toHaveLength(0);
  });

  it("marks a plain link with an extensionless href", () => {
    create("see [Quick insert](/writing/quick-insert) now");
    send([entry("/writing/quick-insert", 1)]);
    const [el] = marked();
    expect(el.textContent).toBe("Quick insert");
    expect(el.getAttribute("data-link-guardian-reason")).toBe("missing-file");
    expect(el.getAttribute("title")).toBe(REASON_LABELS["missing-file"]);
  });

  it("marks a markdownFileLink node", () => {
    create("[Gone](./gone.md)");
    send([entry("./gone.md", 1)]);
    expect(marked()).toHaveLength(1);
    expect(marked()[0].className).toContain("markdown-file-link");
  });

  it("marks a wikilink node", () => {
    create("[[Nope]]");
    send([
      entry("nope", 1, { linkType: "wikilink", reason: "unresolved-wikilink" }),
    ]);
    const [el] = marked();
    expect(el).toBeDefined();
    expect(el.getAttribute("title")).toBe(REASON_LABELS["unresolved-wikilink"]);
  });

  it("marks an image node", () => {
    create("![alt](missing/pic)");
    send([entry("missing/pic", 1)]);
    expect(editor.view.dom.querySelector("img.link-guardian-broken")).not.toBe(
      null,
    );
  });

  it("leaves an unreported link alone", () => {
    create("[a](/x/one) and [b](/x/two)");
    send([entry("/x/two", 1)]);
    expect(marked().map((e) => e.textContent)).toEqual(["b"]);
  });

  it("picks links to one target by report order", () => {
    create("[first](/x/t)\n\n[second](/x/t)");
    send([entry("/x/t", 1), entry("/x/t", 3)]);
    expect(marked().map((e) => e.textContent)).toEqual(["first", "second"]);
  });

  it("replaces decorations on a later report", () => {
    create("[a](/x/one) and [b](/x/two)");
    send([entry("/x/one", 1)]);
    send([entry("/x/two", 1)]);
    expect(marked().map((e) => e.textContent)).toEqual(["b"]);
    send([]);
    expect(marked()).toHaveLength(0);
  });

  it("maps decorations through an edit before the link", () => {
    create("[a](/x/one)");
    send([entry("/x/one", 1)]);
    editor.commands.insertContentAt(1, "hello ");
    expect(marked().map((e) => e.textContent)).toEqual(["a"]);
  });

  it("does not change the saved Markdown", () => {
    create("[a](/x/one)");
    const before = editor.getMarkdown();
    send([entry("/x/one", 1)]);
    expect(editor.getMarkdown()).toBe(before);
  });

  it("marks exactly the reported set in a note with every link form", () => {
    create(
      [
        "[ok](https://example.com) and [plain](/writing/quick-insert)",
        "[note](./gone.md) and [[Nope]] and ![i](missing/pic)",
        "[fine](/fine/page) and [[Fine]]",
      ].join("\n\n"),
    );
    send([
      entry("/writing/quick-insert", 1),
      entry("./gone.md", 3),
      entry("nope", 3, { linkType: "wikilink", reason: "unresolved-wikilink" }),
      entry("missing/pic", 3),
    ]);
    expect(marked()).toHaveLength(4);
  });

  it("sets the ignored flag from the report, marks nothing while set, and clears it", () => {
    create("[a](/x/one)");
    const root = editor.view.dom;
    send([entry("/x/one", 1)], { pattern: "docs/site/" });
    expect(root.hasAttribute("data-link-guardian-ignored")).toBe(true);
    expect(marked()).toHaveLength(0);
    send([entry("/x/one", 1)]);
    expect(root.hasAttribute("data-link-guardian-ignored")).toBe(false);
    expect(marked()).toHaveLength(1);
  });
});
