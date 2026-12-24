/** @jest-environment jsdom */
/**
 * Alert header (content review C-11): a 16px codicon and a sentence-case
 * label per type, with the markdown left untouched.
 */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { GitHubAlerts } from "../../../webview/extensions/githubAlerts";

const CASES = [
  ["NOTE", "info", "Note"],
  ["TIP", "lightbulb", "Tip"],
  ["IMPORTANT", "report", "Important"],
  ["WARNING", "warning", "Warning"],
  ["CAUTION", "error", "Caution"],
] as const;

function createEditor(markdown: string): Editor {
  const element = document.createElement("div");
  document.body.appendChild(element);
  return new Editor({
    element,
    extensions: [StarterKit, GitHubAlerts, Markdown],
    content: markdown,
    contentType: "markdown",
  });
}

describe("GitHub alert header", () => {
  it.each(CASES)(
    "%s shows the %s codicon and label %s",
    (type, icon, label) => {
      const md = `> [!${type}]\n> Body text.`;
      const editor = createEditor(md);
      const header = editor.view.dom.querySelector(".github-alert-header");
      const iconSlot = header?.querySelector(".github-alert-icon");
      expect(iconSlot?.querySelector(`.codicon-${icon}`)).not.toBeNull();
      expect(iconSlot?.textContent).toBe("");
      expect(header?.querySelector(".github-alert-label")?.textContent).toBe(
        label,
      );
      expect(editor.getMarkdown()).toBe(md);
      editor.destroy();
    },
  );

  it("updates icon and label when the type changes", () => {
    const editor = createEditor("> [!NOTE]\n> Body.");
    let pos = -1;
    editor.state.doc.descendants((node, p) => {
      if (node.type.name === "githubAlert") pos = p;
      return pos === -1;
    });
    editor.view.dispatch(
      editor.state.tr.setNodeAttribute(pos, "alertType", "CAUTION"),
    );
    const header = editor.view.dom.querySelector(".github-alert-header");
    expect(header?.querySelector(".codicon-error")).not.toBeNull();
    expect(header?.querySelector(".codicon-info")).toBeNull();
    expect(header?.querySelector(".github-alert-label")?.textContent).toBe(
      "Caution",
    );
    editor.destroy();
  });
});
