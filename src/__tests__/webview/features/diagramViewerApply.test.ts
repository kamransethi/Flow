/** @jest-environment jsdom */
jest.mock("mermaid", () => ({
  __esModule: true,
  default: { initialize: jest.fn(), parse: jest.fn(), render: jest.fn() },
}));

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { Mermaid } from "../../../webview/extensions/mermaid";
import { applyDiagramSourceToDoc } from "../../../webview/features/diagramViewerApply";

function makeEditor(markdown: string): Editor {
  const element = document.createElement("div");
  document.body.appendChild(element);
  const editor = new Editor({
    element,
    extensions: [
      Mermaid,
      StarterKit.configure({ codeBlock: false }),
      Markdown.configure({ markedOptions: { gfm: true } }),
    ],
  });
  editor.commands.setContent(markdown, { contentType: "markdown" });
  return editor;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("applyDiagramSourceToDoc (spec 215)", () => {
  it("replaces the matching diagram block's source", () => {
    const editor = makeEditor("```mermaid\ngraph TD\n  A-->B\n```");
    const ok = applyDiagramSourceToDoc(
      editor,
      "mermaid",
      1,
      "graph TD\n  A-->C",
      "graph TD\n  A-->B",
    );
    expect(ok).toBe(true);
    expect(editor.getMarkdown()).toContain("A-->C");
    editor.destroy();
  });

  it("refuses to overwrite a block whose source changed since the viewer opened", () => {
    const editor = makeEditor("```mermaid\ngraph TD\n  A-->B\n```");
    const ok = applyDiagramSourceToDoc(
      editor,
      "mermaid",
      1,
      "graph TD\n  A-->C",
      "graph TD\n  something-else",
    );
    expect(ok).toBe(false);
    expect(editor.getMarkdown()).toContain("A-->B");
    editor.destroy();
  });

  it("returns false when the nth diagram no longer exists", () => {
    const editor = makeEditor("```mermaid\ngraph TD\n  A-->B\n```");
    expect(applyDiagramSourceToDoc(editor, "mermaid", 2, "x")).toBe(false);
    editor.destroy();
  });
});
