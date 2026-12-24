/** @jest-environment jsdom */

/**
 * Typing a code fence (spec 148 item 11): `` ```text``` `` on one line and a
 * lone fence plus Enter become code blocks, on the production extensions and
 * input-rule pipeline. Single backticks and bold keep working, the Mermaid
 * rule is not shadowed, Backspace gives the typed characters back, and the
 * saved Markdown is a fenced block with no backslash-escaped backticks.
 */

import type { Editor } from "@tiptap/core";
import { buildPanelsTestEditor } from "../../extensions/panels/testEditorHelper";
import { setMarkdownContentWithoutHistory } from "../../../webview/core/editorExtensions";
import { getEditorMarkdownForSync } from "../../../webview/utils/markdownSerialization";

let editor: Editor | undefined;

afterEach(() => {
  editor?.destroy();
  editor = undefined;
});

function mount(): Editor {
  const element = document.createElement("div");
  document.body.appendChild(element);
  editor = buildPanelsTestEditor(
    [
      "codeBlock",
      "markdownInputRules",
      "undoGrouping",
      "backspaceKeymap",
      "code",
      "bulletList",
      "listItem",
      "mermaid",
    ],
    { element },
  );
  setMarkdownContentWithoutHistory(editor, "");
  return editor;
}

function typeText(target: Editor, text: string): void {
  for (const ch of text) {
    const { from, to } = target.state.selection;
    const handled = target.view.someProp("handleTextInput", (f) =>
      f(target.view, from, to, ch, () =>
        target.state.tr.insertText(ch, from, to),
      ),
    );
    if (!handled) {
      target.view.dispatch(target.state.tr.insertText(ch, from, to));
    }
  }
}

function pressKey(target: Editor, key: string): boolean {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
  });
  return (
    target.view.someProp("handleKeyDown", (f) => f(target.view, event)) ?? false
  );
}

function blocks(target: Editor): string[] {
  const out: string[] = [];
  target.state.doc.forEach((node) => {
    out.push(`${node.type.name}:${node.textContent}`);
  });
  if (out.length > 1 && out[out.length - 1] === "paragraph:") out.pop();
  return out;
}

function firstCodeBlockLanguage(target: Editor): string | null | undefined {
  let language: string | null | undefined;
  target.state.doc.descendants((node) => {
    if (language === undefined && node.type.name === "codeBlock") {
      language = node.attrs.language as string | null;
    }
    return language === undefined;
  });
  return language;
}

const saved = (target: Editor) => getEditorMarkdownForSync(target).trim();

describe("one-line fence: ```text```", () => {
  it("becomes a code block containing the text", () => {
    const e = mount();
    typeText(e, "```text```");
    expect(blocks(e)).toEqual(["codeBlock:text"]);
    expect(firstCodeBlockLanguage(e)).toBeNull();
    expect(e.state.selection.$from.parent.type.name).toBe("codeBlock");
    expect(e.state.selection.$from.parentOffset).toBe(4);
  });

  it("saves as a fenced block with no backslash-escaped backticks", () => {
    const e = mount();
    typeText(e, "```text```");
    expect(saved(e)).toBe("```\ntext\n```");
    expect(saved(e)).not.toContain("\\");
  });

  it("keeps a body with spaces whose first word is not plain lowercase", () => {
    const e = mount();
    typeText(e, "```1 + 1```");
    expect(blocks(e)).toEqual(["codeBlock:1 + 1"]);
    expect(firstCodeBlockLanguage(e)).toBeNull();
    expect(saved(e)).toBe("```\n1 + 1\n```");
  });

  it("holds `mermaid` as text, not as a diagram", () => {
    const e = mount();
    typeText(e, "```mermaid```");
    expect(blocks(e)).toEqual(["codeBlock:mermaid"]);
  });

  it("keeps typing inside the new block", () => {
    const e = mount();
    typeText(e, "```text```");
    typeText(e, "!");
    expect(blocks(e)).toEqual(["codeBlock:text!"]);
  });

  it("Backspace right after the conversion gives the typed characters back", () => {
    const e = mount();
    typeText(e, "```text```");
    expect(pressKey(e, "Backspace")).toBe(true);
    expect(blocks(e)).toEqual(["paragraph:```text```"]);
  });

  it("does nothing mid-paragraph", () => {
    const e = mount();
    typeText(e, "see ```text```");
    expect(blocks(e)).toEqual(["paragraph:see ```text```"]);
  });

  it("does nothing in a heading", () => {
    const e = mount();
    typeText(e, "# ");
    typeText(e, "```text```");
    expect(blocks(e)).toEqual(["heading:```text```"]);
  });

  it("leaves a list item's first paragraph alone (it cannot hold a code block)", () => {
    const e = mount();
    e.commands.toggleBulletList();
    typeText(e, "```text```");
    const item = e.state.doc.firstChild?.firstChild;
    expect(e.state.doc.firstChild?.type.name).toBe("bulletList");
    expect(item?.firstChild?.type.name).toBe("paragraph");
    expect(item?.textContent).toBe("```text```");
  });
});

describe("lone fence + Enter", () => {
  it("``` and Enter makes an empty code block", () => {
    const e = mount();
    typeText(e, "```");
    expect(pressKey(e, "Enter")).toBe(true);
    expect(blocks(e)).toEqual(["codeBlock:"]);
    expect(firstCodeBlockLanguage(e)).toBeNull();
    expect(e.state.selection.$from.parent.type.name).toBe("codeBlock");
  });

  it("```ts and Enter makes an empty code block with that language", () => {
    const e = mount();
    typeText(e, "```ts");
    expect(pressKey(e, "Enter")).toBe(true);
    expect(blocks(e)).toEqual(["codeBlock:"]);
    expect(firstCodeBlockLanguage(e)).toBe("ts");
  });

  it("the new block takes typed code and saves as a fence", () => {
    const e = mount();
    typeText(e, "```");
    pressKey(e, "Enter");
    typeText(e, "x = 1");
    expect(saved(e)).toBe("```\nx = 1\n```");
  });

  it("Enter keeps its usual job after other text", () => {
    const e = mount();
    e.commands.insertContent("```ts more");
    pressKey(e, "Enter");
    expect(blocks(e)).toEqual(["paragraph:```ts more"]);
    expect(e.state.selection.$from.parent.textContent).toBe("");
    expect(e.state.selection.$from.pos).toBeGreaterThan(
      "```ts more".length + 1,
    );
  });

  it("```mermaid and Enter is left to the Mermaid rule", () => {
    const e = mount();
    e.commands.insertContent("```mermaid");
    pressKey(e, "Enter");
    expect(blocks(e).some((b) => b.startsWith("codeBlock"))).toBe(false);
  });

  it("Enter in a plain paragraph still splits it", () => {
    const e = mount();
    typeText(e, "abc");
    expect(pressKey(e, "Enter")).toBe(true);
    typeText(e, "def");
    expect(blocks(e)).toEqual(["paragraph:abc", "paragraph:def"]);
  });
});

describe("existing typing shortcuts keep working", () => {
  it("``` and a space still makes a code block", () => {
    const e = mount();
    typeText(e, "``` ");
    expect(blocks(e)).toEqual(["codeBlock:"]);
  });

  it("```ts and a space still carries the language", () => {
    const e = mount();
    typeText(e, "```ts ");
    expect(firstCodeBlockLanguage(e)).toBe("ts");
  });

  it("`x` still makes inline code", () => {
    const e = mount();
    typeText(e, "`x`");
    expect(blocks(e)).toEqual(["paragraph:x"]);
    expect(JSON.stringify(e.getJSON())).toContain('"type":"code"');
    expect(saved(e)).toBe("`x`");
  });

  it("**bold** still makes bold text", () => {
    const e = mount();
    typeText(e, "**bold**");
    expect(blocks(e)).toEqual(["paragraph:bold"]);
    expect(JSON.stringify(e.getJSON())).toContain('"type":"bold"');
  });

  it("```mermaid and a space still makes a Mermaid block", () => {
    const e = mount();
    typeText(e, "```mermaid ");
    expect(blocks(e)[0]).toMatch(/^mermaid:/);
  });
});
