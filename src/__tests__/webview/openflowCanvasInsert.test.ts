/** @jest-environment jsdom */
/**
 * Webview side of `ofk.canvas` (spec 249): the reply inserts a standalone
 * openflow embed node (same `![name](path)` syntax the document renderer and
 * parser understand), only for a pending request.
 */
import type { Editor } from "@tiptap/core";
import { MessageType } from "../../shared/messageTypes";
import { openflowCanvasEmbedMarkdown } from "../../shared/ofkCanvasFile";
import { emitExtensionEvent } from "../../webview/core/extensionEventBus";
import { dispatchHostMessage } from "../../webview/core/hostMessageRouter";
import { insertOpenflowCanvasEmbed } from "../../webview/features/openflowCanvasInsert";
import { extractLinkedContentFromParagraph } from "../../webview/extensions/linkedContentExternalParser";
import "../../webview/extensions/contentRenderers/documentRenderer";

function fakeEditor() {
  const node = { type: "linkedContent", attrs: {} };
  const create = jest.fn((attrs: Record<string, unknown>) => ({
    ...node,
    attrs,
  }));
  const run = jest.fn();
  const insertContent = jest.fn(() => ({ run }));
  type Chain = { focus: jest.Mock; insertContent: jest.Mock };
  const chain: Chain = {
    focus: jest.fn((): Chain => chain),
    insertContent,
  };
  const editor = {
    state: { schema: { nodes: { linkedContent: { create } } } },
    chain: jest.fn(() => chain),
  } as unknown as Editor;
  return { editor, create, insertContent, run };
}

const ctx = (editor: Editor) => ({
  getEditor: () => editor,
  vscode: { postMessage: jest.fn() },
  getCurrentFrontmatter: () => null,
});

describe("openflow canvas embed syntax", () => {
  it("parses back as an openflow linked-content block", () => {
    const md = openflowCanvasEmbedMarkdown(
      "diagram",
      "./diagram.openflow.json",
    );
    expect(md).toBe("![diagram](./diagram.openflow.json)");
    expect(extractLinkedContentFromParagraph(md)).toEqual({
      name: "diagram",
      filePath: "./diagram.openflow.json",
      format: "openflow",
      image: true,
    });
  });

  it("drops brackets from the alt text so the embed stays valid", () => {
    expect(openflowCanvasEmbedMarkdown("a[b]", "./x.openflow.json")).toBe(
      "![ab](./x.openflow.json)",
    );
  });

  it("round-trips a valid name with spaces and lowercase extension", () => {
    const md = openflowCanvasEmbedMarkdown(
      "Q1 Roadmap",
      "./Q1 Roadmap.openflow.json",
    );
    expect(extractLinkedContentFromParagraph(md)).toEqual({
      name: "Q1 Roadmap",
      filePath: "./Q1 Roadmap.openflow.json",
      format: "openflow",
      image: true,
    });
  });
});

describe("insertOpenflowCanvasEmbed", () => {
  it("inserts a linkedContent block pointing at the new canvas", () => {
    const { editor, create, insertContent, run } = fakeEditor();
    insertOpenflowCanvasEmbed(editor, "diagram", "./diagram.openflow.json");
    expect(create).toHaveBeenCalledWith({
      format: "openflow",
      mode: "external",
      filePath: "./diagram.openflow.json",
      name: "diagram",
      linkStyle: "image",
    });
    expect(insertContent).toHaveBeenCalledWith({
      type: "linkedContent",
      attrs: {
        format: "openflow",
        mode: "external",
        filePath: "./diagram.openflow.json",
        name: "diagram",
        linkStyle: "image",
      },
    });
    expect(run).toHaveBeenCalled();
  });

  it("falls back to markdown insertion when the schema node is unavailable", () => {
    const insertContent = jest.fn((): unknown => ({ run: jest.fn() }));
    type Chain = { focus: jest.Mock; insertContent: jest.Mock };
    const chain: Chain = {
      focus: jest.fn((): Chain => chain),
      insertContent,
    };
    const editor = {
      state: { schema: { nodes: {} } },
      chain: () => chain,
    } as unknown as Editor;
    insertOpenflowCanvasEmbed(editor, "diagram", "./diagram.openflow.json");
    expect(insertContent).toHaveBeenCalledWith(
      "![diagram](./diagram.openflow.json)",
      { contentType: "markdown" },
    );
  });
});

describe("OPENFLOW_CANVAS_CREATED host handler", () => {
  it("inserts the embed for the pending requestId", () => {
    const { editor, create } = fakeEditor();
    emitExtensionEvent("ofk:create-canvas", {
      documentPath: "/notes/Team Handbook.md",
      requestId: "req-1",
    });
    expect(
      dispatchHostMessage(
        {
          type: MessageType.OPENFLOW_CANVAS_CREATED,
          requestId: "req-1",
          relativePath: "./Team Handbook.openflow.json",
          name: "Team Handbook",
        },
        ctx(editor),
      ),
    ).toBe(true);
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        format: "openflow",
        filePath: "./Team Handbook.openflow.json",
        name: "Team Handbook",
      }),
    );
  });

  it("ignores replies with no matching pending request", () => {
    const { editor, create } = fakeEditor();
    dispatchHostMessage(
      {
        type: MessageType.OPENFLOW_CANVAS_CREATED,
        requestId: "unknown",
        relativePath: "./x.openflow.json",
        name: "x",
      },
      ctx(editor),
    );
    expect(create).not.toHaveBeenCalled();
  });

  it("a newer request supersedes an older pending request", () => {
    const { editor, create } = fakeEditor();
    emitExtensionEvent("ofk:create-canvas", {
      documentPath: "/notes/note.md",
      requestId: "old-request",
    });
    emitExtensionEvent("ofk:create-canvas", {
      documentPath: "/notes/note.md",
      requestId: "new-request",
    });
    dispatchHostMessage(
      {
        type: MessageType.OPENFLOW_CANVAS_CREATED,
        requestId: "old-request",
        relativePath: "./old.openflow.json",
        name: "old",
      },
      ctx(editor),
    );
    expect(create).not.toHaveBeenCalled();
    dispatchHostMessage(
      {
        type: MessageType.OPENFLOW_CANVAS_CREATED,
        requestId: "new-request",
        relativePath: "./new.openflow.json",
        name: "new",
      },
      ctx(editor),
    );
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ filePath: "./new.openflow.json" }),
    );
  });
});
