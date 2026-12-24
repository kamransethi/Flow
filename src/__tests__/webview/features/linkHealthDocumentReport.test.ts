/** @jest-environment jsdom */
/**
 * Host → webview LINK_HEALTH_DOCUMENT_REPORT (spec 125, ADR 0017): the
 * Broken links section shows this note's link problems from the host's
 * LinkHealthStore, and selecting one moves the cursor to the link.
 */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { MessageType } from "../../../shared/messageTypes";
import type { LinkHealthDocumentReportPayload } from "../../../shared/payloads/linkHealthPayloads";
import {
  dispatchHostMessage,
  type HostMessageContext,
} from "../../../webview/core/hostMessageRouter";
import { listIssuesSections } from "../../../webview/core/issuesSections";
import { WikilinkNode } from "../../../webview/extensions/WikilinkNode";
import { findReportedLinkPosition } from "../../../webview/utils/findReportedLink";
import "../../../webview/features/brokenLinksSection";

let editor: Editor;
let container: HTMLElement;
let counts: Array<number | null>;
let dispose: () => void;

function ctx(): HostMessageContext {
  return {
    getEditor: () => editor,
    vscode: { postMessage: () => {} },
    getCurrentFrontmatter: () => null,
  };
}

function send(payload: LinkHealthDocumentReportPayload): boolean {
  return dispatchHostMessage(
    { type: MessageType.LINK_HEALTH_DOCUMENT_REPORT, ...payload },
    ctx(),
  );
}

/** The text under the cursor's position: the word the link starts with. */
function textAtCursor(): string {
  const { from } = editor.state.selection;
  return editor.state.doc.textBetween(from, from + 4);
}

const REPORT: LinkHealthDocumentReportPayload = {
  entries: [
    {
      sourcePath: "notes/a.md",
      rawTarget: "./gone.md",
      lineNumber: 3,
      context: "see [first](./gone.md)",
      linkType: "markdown",
      reason: "missing-file",
    },
    {
      sourcePath: "notes/a.md",
      rawTarget: "./gone.md",
      lineNumber: 7,
      context: "and [again](./gone.md)",
      linkType: "markdown",
      reason: "missing-file",
    },
  ],
  ambiguous: [],
};

beforeEach(() => {
  document.body.innerHTML = '<div id="editor"></div>';
  editor = new Editor({
    element: document.getElementById("editor") as HTMLElement,
    extensions: [StarterKit, WikilinkNode],
    content:
      "<h1>Title</h1>" +
      '<p>Intro <a href="./ok.md">fine</a></p>' +
      '<p>See <a href="./gone.md">first</a> link</p>' +
      "<p>Middle</p>" +
      '<p>And <a href="./gone.md">again</a> here</p>',
  });
  const section = listIssuesSections().find((s) => s.id === "broken-links")!;
  container = document.createElement("div");
  counts = [];
  const instance = section.mount(container, {
    getEditor: () => editor,
    setCount: (n) => counts.push(n),
  });
  dispose = () => instance.dispose();
});

afterEach(() => {
  dispose();
  editor.destroy();
});

describe("LINK_HEALTH_DOCUMENT_REPORT", () => {
  it("renders this note's broken links in the section", () => {
    expect(send(REPORT)).toBe(true);

    const rows = container.querySelectorAll(".ui-list-row");
    expect(rows).toHaveLength(2);
    expect(container.textContent).toContain("./gone.md");
    expect(counts[counts.length - 1]).toBe(2);
  });

  it("shows the empty state for a note without link problems", () => {
    send({ entries: [], ambiguous: [] });

    expect(container.querySelector(".ui-empty-state-title")?.textContent).toBe(
      "No broken links in this note",
    );
    expect(counts[counts.length - 1]).toBe(0);
  });

  it("moves the cursor to the reported link when a row is selected", () => {
    send(REPORT);
    const rows = container.querySelectorAll<HTMLButtonElement>(".ui-list-row");

    rows[1].click();
    expect(textAtCursor()).toBe("agai");

    rows[0].click();
    expect(textAtCursor()).toBe("firs");
  });
});

describe("findReportedLinkPosition", () => {
  it("finds a wikilink by its normalised name", () => {
    editor.commands.setContent(
      "<p>One</p>" +
        '<p>Go to <span data-wikilink data-wikilink-id="Folder/Nowhere.md"></span></p>',
    );
    const report: LinkHealthDocumentReportPayload = {
      entries: [
        {
          sourcePath: "a.md",
          rawTarget: "folder/nowhere",
          lineNumber: 3,
          context: "",
          linkType: "wikilink",
          reason: "unresolved-wikilink",
        },
      ],
      ambiguous: [],
    };

    const pos = findReportedLinkPosition(editor.state.doc, report, 3);

    expect(pos).not.toBeNull();
    expect(editor.state.doc.nodeAt(pos!)?.type.name).toBe("wikilink");
  });

  it("returns null for a line the report does not list", () => {
    expect(findReportedLinkPosition(editor.state.doc, REPORT, 99)).toBeNull();
  });

  it("falls back to the target's text when no link carries it", () => {
    editor.commands.setContent("<p>plain ./gone.md text</p>");
    const pos = findReportedLinkPosition(editor.state.doc, REPORT, 3);
    expect(editor.state.doc.textBetween(pos!, pos! + 9)).toBe("./gone.md");
  });
});
