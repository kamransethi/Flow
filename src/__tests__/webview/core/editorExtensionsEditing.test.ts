/** @jest-environment jsdom */

/**
 * Live-editor behaviour of the production extension list from
 * `buildEditorExtensions`: input rules, placeholder, underline/highlight
 * serialization, code block keymap, and history-free document loads.
 */

import type { Editor } from "@tiptap/core";
import { buildPanelsTestEditor } from "../../extensions/panels/testEditorHelper";
import { productionMarkdownPipeline } from "../../helpers/productionSchema";
import {
  editorPlaceholderText,
  emptyPlaceholderClass,
  setMarkdownContentWithoutHistory,
} from "../../../webview/core/editorExtensions";

const LIST_EXTENSIONS = [
  "bulletList",
  "listItem",
  "listKit",
  "taskList",
  "taskItem",
];

let editor: Editor | undefined;

afterEach(() => {
  editor?.destroy();
  editor = undefined;
});

function mount(extra: readonly string[] = []): Editor {
  const element = document.createElement("div");
  document.body.appendChild(element);
  editor = buildPanelsTestEditor(extra, { element });
  return editor;
}

/** Type characters one at a time through the input-rule pipeline. */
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

function pressKey(
  target: Editor,
  key: string,
  modifiers: { ctrlKey?: boolean; metaKey?: boolean } = {},
): boolean {
  const event = new KeyboardEvent("keydown", { key, ...modifiers });
  return (
    target.view.someProp("handleKeyDown", (f) => f(target.view, event)) ?? false
  );
}

describe("T-06: Typography is not registered", () => {
  it("leaves quotes, dashes and arrows as typed", () => {
    const { extensions } = productionMarkdownPipeline();
    expect(extensions.map((e) => e.name)).not.toContain("typography");
  });
});

describe("T-22: underline saves as <u>", () => {
  it("round-trips `<u>` unchanged", () => {
    const { markdown } = productionMarkdownPipeline();
    const md = "a <u>under</u> b";
    expect(markdown.serialize(markdown.parse(md)).trim()).toBe(md);
  });

  it("serializes a toggled underline mark as <u>", () => {
    const e = mount();
    e.commands.setContent("<p>a under b</p>");
    e.commands.setTextSelection({ from: 3, to: 8 });
    e.commands.toggleUnderline();
    expect(e.getMarkdown().trim()).toBe("a <u>under</u> b");
  });
});

describe("T-21: ==text== highlight input rule", () => {
  it("turns ==text== into a highlight that saves as <mark>", () => {
    const e = mount(["highlight"]);
    e.commands.setContent("<p></p>");
    e.commands.focus("end");
    typeText(e, "a ==hi==");
    expect(e.getMarkdown().trim()).toBe("a <mark>hi</mark>");
  });
});

describe("T-07: bullet list input rules", () => {
  it.each(["-", "*", "+"])("`%s ` starts a bullet list", (marker) => {
    const e = mount(LIST_EXTENSIONS);
    e.commands.setContent("<p></p>");
    e.commands.focus("end");
    typeText(e, `${marker} item`);
    expect(e.getJSON().content?.[0]?.type).toBe("bulletList");
    expect(e.getMarkdown().trim()).toBe("- item");
  });

  it("`- [ ] ` produces a task item, not a bullet containing `[ ]`", () => {
    const e = mount(LIST_EXTENSIONS);
    e.commands.setContent("<p></p>");
    e.commands.focus("end");
    typeText(e, "- [ ] todo");
    expect(e.getJSON().content?.[0]?.type).toBe("taskList");
    expect(e.getMarkdown().trim()).toBe("- [ ] todo");
  });

  it("`- [x] ` produces a checked task item", () => {
    const e = mount(LIST_EXTENSIONS);
    e.commands.setContent("<p></p>");
    e.commands.focus("end");
    typeText(e, "- [x] done");
    expect(e.getMarkdown().trim()).toBe("- [x] done");
  });

  it("converts only the current item of a longer bullet list", () => {
    const e = mount(LIST_EXTENSIONS);
    e.commands.setContent("- one\n- \n- three", { contentType: "markdown" });
    // Caret into the empty second item.
    let emptyItemPos = -1;
    e.state.doc.descendants((node, pos) => {
      if (
        emptyItemPos < 0 &&
        node.type.name === "paragraph" &&
        !node.content.size
      ) {
        emptyItemPos = pos + 1;
      }
    });
    e.commands.setTextSelection(emptyItemPos);
    typeText(e, "[ ] two");
    // (The trailing-node extension keeps an empty paragraph at the end.)
    expect(
      e
        .getJSON()
        .content?.slice(0, 3)
        .map((n) => n.type),
    ).toEqual(["bulletList", "taskList", "bulletList"]);
    expect(e.getMarkdown()).toContain("- [ ] two");
  });
});

describe("T-08: placeholder", () => {
  it("uses the real config: function text, showOnlyCurrent, is-editor-empty", () => {
    const e = mount(["placeholder"]);
    const options = e.extensionManager.extensions.find(
      (ext) => ext.name === "placeholder",
    )?.options as Record<string, unknown>;
    expect(options.emptyEditorClass).toBe("is-editor-empty");
    expect(options.emptyNodeClass).toBe(emptyPlaceholderClass);
    expect(options.showOnlyCurrent).toBe(true);
    expect(options.placeholder).toBe(editorPlaceholderText);
  });

  it("never decorates a diagram or document card as an empty prose block", () => {
    const linkedCard = { type: { name: "linkedContent" } } as never;
    const paragraph = { type: { name: "paragraph" } } as never;
    expect(emptyPlaceholderClass({ node: linkedCard })).toBe("");
    expect(
      editorPlaceholderText({
        editor: { isEmpty: true } as never,
        node: linkedCard,
      }),
    ).toBe("");
    expect(emptyPlaceholderClass({ node: paragraph })).toBe("is-empty");
  });

  it("shows the empty-document prompt", () => {
    const e = mount(["placeholder"]);
    e.commands.setContent("<p></p>");
    e.commands.setTextSelection(1);
    const p = e.view.dom.querySelector("p");
    expect(p?.classList.contains("is-editor-empty")).toBe(true);
    expect(p?.getAttribute("data-placeholder")).toBe(
      "Start writing, or type / for blocks",
    );
  });

  it("names the heading level in an empty heading", () => {
    const e = mount(["placeholder"]);
    e.commands.setContent("<p>text</p><h2></h2>");
    // Inside the empty heading (a trailing paragraph follows it).
    e.commands.setTextSelection(7);
    const h2 = e.view.dom.querySelector("h2");
    expect(h2?.classList.contains("is-empty")).toBe(true);
    expect(h2?.getAttribute("data-placeholder")).toBe("Heading 2");
  });

  it("only the current empty paragraph gets the slash hint", () => {
    const e = mount(["placeholder"]);
    e.commands.setContent("<p>text</p><p></p><p></p>");
    e.commands.setTextSelection(e.state.doc.content.size - 1);
    const empties = e.view.dom.querySelectorAll("p.is-empty");
    expect(empties).toHaveLength(1);
    expect(empties[0].getAttribute("data-placeholder")).toBe(
      "Type / for blocks",
    );
  });
});

describe("T-03: loading a document is not undoable", () => {
  it("Undo right after load keeps the loaded content", () => {
    const e = mount();
    setMarkdownContentWithoutHistory(e, "# Title\n\nBody");
    expect(e.can().undo()).toBe(false);
    e.commands.undo();
    expect(e.getMarkdown().trim()).toBe("# Title\n\nBody");
  });

  it("Undo after an external reload does not revert to the old content", () => {
    const e = mount();
    setMarkdownContentWithoutHistory(e, "old");
    setMarkdownContentWithoutHistory(e, "new from disk");
    e.commands.undo();
    expect(e.getMarkdown().trim()).toBe("new from disk");
  });

  it("clears undo steps from edits made before a reload", () => {
    const e = mount();
    setMarkdownContentWithoutHistory(e, "old");
    e.commands.insertContent(" local");
    expect(e.can().undo()).toBe(true);
    setMarkdownContentWithoutHistory(e, "new from disk");
    expect(e.can().undo()).toBe(false);
    e.commands.undo();
    expect(e.getMarkdown().trim()).toBe("new from disk");
  });
});

describe("T-19: code block", () => {
  function codeBlockOptions(e: Editor): Record<string, unknown> {
    return e.extensionManager.extensions.find((ext) => ext.name === "codeBlock")
      ?.options as Record<string, unknown>;
  }

  it("indents with two spaces and has no default language", () => {
    const e = mount(["codeBlock"]);
    const options = codeBlockOptions(e);
    expect(options.enableTabIndentation).toBe(true);
    expect(options.tabSize).toBe(2);
    expect(options.defaultLanguage).toBeNull();
  });

  it("a new code block saves as a bare fence", () => {
    const e = mount(["codeBlock"]);
    e.commands.setContent("<p>x</p>");
    e.commands.setTextSelection(1);
    e.commands.setCodeBlock();
    expect(e.getMarkdown().trim()).toBe("```\nx\n```");
  });

  it("Mod-a selects the code block text first, then the document", () => {
    const e = mount(["codeBlock"]);
    e.commands.setContent("before\n\n```js\nconst a = 1;\n```\n\nafter", {
      contentType: "markdown",
    });
    let codeStart = -1;
    e.state.doc.descendants((node, pos) => {
      if (node.type.name === "codeBlock") codeStart = pos + 1;
    });
    e.commands.setTextSelection(codeStart + 2);

    expect(pressKey(e, "a", { ctrlKey: true })).toBe(true);
    const { from, to } = e.state.selection;
    expect(e.state.doc.textBetween(from, to)).toBe("const a = 1;");

    pressKey(e, "a", { ctrlKey: true });
    expect(e.state.selection.from).toBe(0);
    expect(e.state.selection.to).toBe(e.state.doc.content.size);
  });
});

const INPUT_RULE_EXTENSIONS = [
  ...LIST_EXTENSIONS,
  "orderedList",
  "link",
  "code",
  "codeBlock",
  "markdownInputRules",
];

describe("T-21: `1) ` ordered list input rule", () => {
  it("`1) ` starts an ordered list", () => {
    const e = mount(INPUT_RULE_EXTENSIONS);
    e.commands.setContent("<p></p>");
    e.commands.focus("end");
    typeText(e, "1) item");
    expect(e.getJSON().content?.[0]?.type).toBe("orderedList");
    expect(e.getMarkdown().trim()).toBe("1. item");
  });

  it("keeps the typed start number", () => {
    const e = mount(INPUT_RULE_EXTENSIONS);
    e.commands.setContent("<p></p>");
    e.commands.focus("end");
    typeText(e, "3) third");
    const list = e.getJSON().content?.[0];
    expect(list?.type).toBe("orderedList");
    expect(list?.attrs?.start).toBe(3);
  });

  it("does not fire mid-line", () => {
    const e = mount(INPUT_RULE_EXTENSIONS);
    e.commands.setContent("<p></p>");
    e.commands.focus("end");
    typeText(e, "see 1) here");
    expect(e.getJSON().content?.[0]?.type).toBe("paragraph");
  });
});

describe("T-21: `[text](url)` link input rule", () => {
  function linkOf(e: Editor): { text: string; href: unknown } | null {
    let found: { text: string; href: unknown } | null = null;
    e.state.doc.descendants((node) => {
      const link = node.marks.find((m) => m.type.name === "link");
      if (!found && node.isText && link) {
        found = { text: node.text ?? "", href: link.attrs.href };
      }
    });
    return found;
  }

  it("turns a typed markdown link into linked text", () => {
    const e = mount(INPUT_RULE_EXTENSIONS);
    e.commands.setContent("<p></p>");
    e.commands.focus("end");
    typeText(e, "go [docs](https://example.com/a) now");
    expect(linkOf(e)).toEqual({ text: "docs", href: "https://example.com/a" });
    expect(e.state.doc.textContent).toBe("go docs now");
    expect(e.getMarkdown().trim()).toBe("go [docs](https://example.com/a) now");
  });

  it("leaves text whose url fails link validation", () => {
    const e = mount(INPUT_RULE_EXTENSIONS);
    e.commands.setContent("<p></p>");
    e.commands.focus("end");
    typeText(e, "[x](.MD)");
    expect(linkOf(e)).toBeNull();
    expect(e.state.doc.textContent).toBe("[x](.MD)");
  });

  it("rejects script urls", () => {
    const e = mount(INPUT_RULE_EXTENSIONS);
    e.commands.setContent("<p></p>");
    e.commands.focus("end");
    typeText(e, "[x](javascript:alert/1)");
    expect(linkOf(e)).toBeNull();
  });

  it("does not convert image syntax", () => {
    const e = mount(INPUT_RULE_EXTENSIONS);
    e.commands.setContent("<p></p>");
    e.commands.focus("end");
    typeText(e, "![alt](https://example.com/a.png)");
    expect(linkOf(e)).toBeNull();
  });

  it("never fires inside a code block", () => {
    const e = mount(INPUT_RULE_EXTENSIONS);
    e.commands.setContent("```\n\n```", { contentType: "markdown" });
    let codeStart = -1;
    e.state.doc.descendants((node, pos) => {
      if (node.type.name === "codeBlock") codeStart = pos + 1;
    });
    e.commands.setTextSelection(codeStart);
    typeText(e, "[a](https://example.com)");
    expect(linkOf(e)).toBeNull();
    expect(e.state.doc.textContent).toBe("[a](https://example.com)");
  });

  it("never fires inside inline code", () => {
    const e = mount(INPUT_RULE_EXTENSIONS);
    e.commands.setContent("<p><code>[a](https://example.com</code></p>");
    e.commands.focus("end");
    typeText(e, ")");
    expect(linkOf(e)).toBeNull();
    expect(e.state.doc.textContent).toBe("[a](https://example.com)");
  });
});
