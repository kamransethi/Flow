/** @jest-environment jsdom */
/**
 * Slash-range contract for the diagram insert commands (spec 251): choosing
 * one replaces the typed slash text for confirm and cancel/untitled outcomes.
 */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import "../../webview/core/editorCommands";
import "../../webview/core/builtinCommands";
import { runEditorCommand } from "../../webview/core/editorCommands";

function makeEditor(slash: string): Editor {
  return new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [
      StarterKit,
      Markdown.configure({ markedOptions: { gfm: true, breaks: true } }),
    ],
    content: `<p>${slash}</p>`,
  });
}

const markdown = (editor: Editor): string =>
  (editor as unknown as { getMarkdown(): string }).getMarkdown();

const rangeFor = (slash: string) => ({ from: 1, to: 1 + slash.length });

describe("slash range replacement", () => {
  it.each([
    ["d2.insert", "/d2", "```d2", "client -> api: request"],
    ["dot.insert", "/dot", "```dot", "digraph G {"],
    ["drawio.insert", "/drawio", "```drawio", "<mxfile"],
  ])(
    "%s confirm replaces the slash text with the starter fence",
    (id, slash, fence, body) => {
      const editor = makeEditor(slash);
      try {
        runEditorCommand(id as never, editor, { range: rangeFor(slash) });
        const out = markdown(editor);
        expect(out).toContain(fence);
        expect(out).toContain(body);
        expect(out).not.toContain(slash);
      } finally {
        editor.destroy();
      }
    },
  );

  it("ofk.canvas removes /canvas before the host round-trip (cancel leaves no slash text)", () => {
    const editor = makeEditor("/canvas");
    type Detail = { documentPath: string; requestId: string };
    const seen: Detail[] = [];
    const listener = (event: Event) =>
      seen.push((event as CustomEvent<Detail>).detail);
    window.addEventListener("ofk:create-canvas", listener);
    try {
      runEditorCommand("ofk.canvas", editor, { range: rangeFor("/canvas") });
      // No host reply = cancel: nothing inserted, and the slash text is gone.
      expect(editor.getText().trim()).toBe("");
      expect(markdown(editor)).not.toContain("/canvas");
      expect(seen).toHaveLength(1);
    } finally {
      window.removeEventListener("ofk:create-canvas", listener);
      editor.destroy();
    }
  });

  it("ofk.canvas removes /canvas on untitled/collision paths too (host sends no reply)", () => {
    const editor = makeEditor("/canvas");
    const previous = window.__editorDocumentFsPath;
    window.__editorDocumentFsPath = "";
    try {
      runEditorCommand("ofk.canvas", editor, { range: rangeFor("/canvas") });
      expect(markdown(editor)).not.toContain("/canvas");
      expect(editor.getText().trim()).toBe("");
    } finally {
      window.__editorDocumentFsPath = previous;
      editor.destroy();
    }
  });

  it("removes /canvas even when the host reply is for another request", () => {
    const editor = makeEditor("/canvas");
    try {
      runEditorCommand("ofk.canvas", editor, { range: rangeFor("/canvas") });
      window.dispatchEvent(
        new MessageEvent("message", {
          data: {
            type: "openflowCanvasCreated",
            requestId: "other-request",
            relativePath: "./other.openflow.json",
            name: "other",
          },
        }),
      );
      expect(markdown(editor)).not.toContain("/canvas");
      expect(markdown(editor)).not.toContain("other.openflow.json");
    } finally {
      editor.destroy();
    }
  });
});
