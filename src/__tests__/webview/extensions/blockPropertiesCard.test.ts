/** @jest-environment jsdom */
/**
 * Block properties card (callouts) and the code block toolbar on a real
 * TipTap editor: when the card shows, what each control does to the document
 * and its Markdown, keyboard open/close, and that a code block has exactly one
 * panel.
 */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { TextSelection } from "@tiptap/pm/state";
import { MessageType } from "../../../shared/messageTypes";
import { BlockPropertiesCard } from "../../../webview/extensions/blockPropertiesCard";
import { CodeBlockWithUi } from "../../../webview/extensions/codeBlockShikiWithUi";
import { GitHubAlerts } from "../../../webview/extensions/githubAlerts";
import {
  commandLabel,
  runEditorCommand,
} from "../../../webview/core/editorCommands";
import "../../../webview/core/builtinCommands";

const mockPost = jest.fn();
jest.mock("../../../webview/utils/vscodeApi", () => ({
  postVsCodeMessage: (msg: unknown) => mockPost(msg),
  getVscodeApi: () => ({ postMessage: (msg: unknown) => mockPost(msg) }),
}));

const LOWLIGHT_STUB = {
  listLanguages: () => [],
  registered: () => false,
  highlight: () => ({ type: "root", children: [] }),
  highlightAuto: () => ({ type: "root", children: [] }),
};

let editor: Editor;
let writeText: jest.Mock;

function createEditor(markdown: string): Editor {
  const element = document.createElement("div");
  document.body.appendChild(element);
  return new Editor({
    element,
    extensions: [
      StarterKit.configure({ codeBlock: false }),
      CodeBlockWithUi.configure({ lowlight: LOWLIGHT_STUB as never }),
      GitHubAlerts,
      BlockPropertiesCard,
      Markdown,
    ],
    content: markdown,
    contentType: "markdown",
  });
}

function posOfText(text: string, offset = 0): number {
  let found = -1;
  editor.state.doc.descendants((node, pos) => {
    if (found === -1 && node.isText && node.text?.includes(text)) {
      found = pos + node.text.indexOf(text) + offset;
    }
    return found === -1;
  });
  return found;
}

function posOfType(type: string): number {
  let found = -1;
  editor.state.doc.descendants((node, pos) => {
    if (found === -1 && node.type.name === type) found = pos;
    return found === -1;
  });
  return found;
}

function card(): HTMLElement | null {
  return document.querySelector<HTMLElement>(".ui-block-card");
}

function cardShown(): boolean {
  return card()?.dataset.open === "true";
}

function role<T extends HTMLElement>(name: string): T {
  const el = card()?.querySelector<T>(`[data-role="${name}"]`);
  if (!el) throw new Error(`no [data-role="${name}"] in the card`);
  return el;
}

function languageInput(): HTMLInputElement {
  const input = editor.view.dom.querySelector<HTMLInputElement>(
    ".code-block-ui-language input",
  );
  if (!input) throw new Error("no language select in the code block toolbar");
  return input;
}

function toolbarButton(action: string): HTMLButtonElement {
  const button = editor.view.dom.querySelector<HTMLButtonElement>(
    `.ui-embed-card-toolbar [data-action="${action}"]`,
  );
  if (!button) throw new Error(`no ${action} button in the toolbar`);
  return button;
}

function caretAt(pos: number): void {
  editor.view.dispatch(
    editor.state.tr.setSelection(TextSelection.create(editor.state.doc, pos)),
  );
}

function focusEditor(): void {
  editor.view.dom.focus();
}

async function settle(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

function keydown(target: EventTarget, init: KeyboardEventInit): void {
  target.dispatchEvent(
    new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }),
  );
}

const CODE = "Intro\n\n```typescript\nconst a = 1;\n```\n\nOutro";
const CALLOUT = "Intro\n\n> [!NOTE]\n> Remember this.\n\nOutro";

beforeAll(() => {
  // Undo scrolls the selection into view, which needs layout jsdom lacks.
  const empty = {
    length: 0,
    item: () => null,
    [Symbol.iterator]: [][Symbol.iterator],
  };
  Range.prototype.getClientRects = () => empty as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
});

beforeEach(() => {
  mockPost.mockClear();
  writeText = jest.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  delete document.documentElement.dataset.codeBlockWrap;
});

afterEach(() => {
  editor?.destroy();
  document.body.innerHTML = "";
});

describe("visibility", () => {
  beforeEach(() => {
    editor = createEditor(CALLOUT);
    focusEditor();
  });

  it("the editor element can take focus in jsdom", () => {
    expect(editor.view.hasFocus()).toBe(true);
  });

  it("shows for a caret in a callout and hides in a paragraph", () => {
    caretAt(posOfText("Remember", 2));
    expect(cardShown()).toBe(true);
    expect(card()?.getAttribute("aria-label")).toBe("Callout properties");

    caretAt(posOfText("Outro", 1));
    expect(cardShown()).toBe(false);
  });

  it("hides while typing and comes back when the cursor moves", () => {
    caretAt(posOfText("Remember", 2));
    editor.view.dispatch(editor.state.tr.insertText("x"));
    expect(cardShown()).toBe(false);

    caretAt(posOfText("this", 1));
    expect(cardShown()).toBe(true);
  });

  it("hides while the selection bar is up", () => {
    const from = posOfText("Remember");
    editor.view.dispatch(
      editor.state.tr.setSelection(
        TextSelection.create(editor.state.doc, from, from + 5),
      ),
    );
    expect(cardShown()).toBe(false);
  });

  it("hides when focus leaves the editor and returns with it", async () => {
    caretAt(posOfText("Remember", 2));
    const outside = document.body.appendChild(document.createElement("button"));
    outside.focus();
    await settle();
    expect(cardShown()).toBe(false);

    focusEditor();
    await settle();
    expect(cardShown()).toBe(true);
  });

  it("stays hidden in a read-only editor", () => {
    editor.setEditable(false);
    caretAt(posOfText("Remember", 2));
    expect(cardShown()).toBe(false);
  });
});

describe("code block has one panel: its own toolbar", () => {
  beforeEach(() => {
    editor = createEditor(CODE);
    focusEditor();
  });

  it("never opens the floating card, whatever the cursor does", () => {
    caretAt(posOfText("const", 2));
    expect(card()).toBeNull();
    keydown(editor.view.dom, { key: "Enter", altKey: true });
    expect(cardShown()).toBe(false);
    expect(
      document.querySelectorAll('[data-testid="block-properties-card"]'),
    ).toHaveLength(0);
    expect(
      editor.view.dom.querySelectorAll(".ui-embed-card-toolbar"),
    ).toHaveLength(1);
  });

  it("does not show the callout card for a code block inside a callout", () => {
    editor.destroy();
    document.body.innerHTML = "";
    editor = createEditor("> [!NOTE]\n> ```js\n> a()\n> ```");
    focusEditor();
    caretAt(posOfText("a()", 1));
    expect(cardShown()).toBe(false);
    keydown(editor.view.dom, { key: "Enter", altKey: true });
    expect(cardShown()).toBe(false);
    expect(document.activeElement).toBe(languageInput());
  });
});

describe("code block toolbar", () => {
  beforeEach(() => {
    editor = createEditor(CODE);
    focusEditor();
    caretAt(posOfText("const", 2));
  });

  it("shows the language, Wrap, Copy and Turn into paragraph in order", () => {
    expect(languageInput().value).toBe("TypeScript");
    expect(languageInput().getAttribute("aria-label")).toBe("Language");
    const actions = [
      ...editor.view.dom.querySelectorAll(".ui-embed-card-toolbar > *"),
    ];
    expect(
      actions.map((a) => a.getAttribute("data-action") ?? "language"),
    ).toEqual(["language", "wrap", "copy", "unwrap"]);
    const unwrap = toolbarButton("unwrap");
    expect(unwrap.getAttribute("aria-label")).toBe(
      commandLabel("codeBlock.remove"),
    );
    expect(commandLabel("codeBlock.remove")).toBe("Turn into paragraph");
    // It no longer deletes content, so it is not a danger action.
    expect(unwrap.className).not.toContain("danger");
  });

  it("choosing a language rewrites the fence", () => {
    const input = languageInput();
    input.focus();
    input.value = "pyth";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    keydown(input, { key: "Enter" });

    expect(
      editor.state.doc.nodeAt(posOfType("codeBlock"))?.attrs.language,
    ).toBe("python");
    expect(editor.getMarkdown()).toContain("```python\nconst a = 1;\n```");
    expect(languageInput().value).toBe("Python");
  });

  it("choosing Plain text clears the fence language", () => {
    const input = languageInput();
    input.focus();
    input.value = "plain";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    keydown(input, { key: "Enter" });

    expect(editor.getMarkdown()).toContain("```\nconst a = 1;\n```");
  });

  it("an unlisted language is shown as written", () => {
    editor.destroy();
    document.body.innerHTML = "";
    editor = createEditor("```yaml\na: 1\n```");
    expect(languageInput().value).toBe("yaml");
  });

  it("Wrap switches the codeBlockWrap setting for every block", () => {
    toolbarButton("wrap").click();

    expect(document.documentElement.dataset.codeBlockWrap).toBe("disabled");
    expect(mockPost).toHaveBeenCalledWith({
      type: MessageType.UPDATE_SETTING,
      key: "codeBlockWrap",
      value: false,
    });
    expect(toolbarButton("wrap").getAttribute("aria-pressed")).toBe("false");
    expect(editor.getMarkdown()).toBe(CODE);
  });

  it("Copy copies the block's text", async () => {
    toolbarButton("copy").click();
    await settle();
    expect(writeText).toHaveBeenCalledWith("const a = 1;");
    expect(toolbarButton("copy").getAttribute("aria-label")).toBe("Copied");
  });

  it("Turn into paragraph keeps the code as text and undoes", () => {
    toolbarButton("unwrap").click();
    expect(posOfType("codeBlock")).toBe(-1);
    expect(editor.getMarkdown()).toBe("Intro\n\nconst a = 1;\n\nOutro");

    editor.commands.undo();
    expect(editor.getMarkdown()).toBe(CODE);
  });

  it("Escape in the language select returns focus to the text", () => {
    languageInput().focus();
    keydown(languageInput(), { key: "Escape" });
    expect(editor.view.hasFocus()).toBe(true);
    expect(editor.getMarkdown()).toBe(CODE);
  });
});

describe("callout card", () => {
  beforeEach(() => {
    editor = createEditor(CALLOUT);
    focusEditor();
    caretAt(posOfText("Remember", 2));
  });

  it("shows the type and only a (non-danger) Remove action", () => {
    expect(card()?.getAttribute("aria-label")).toBe("Callout properties");
    expect(role<HTMLSelectElement>("type").value).toBe("NOTE");
    expect(
      [...role<HTMLSelectElement>("type").options].map((o) => o.textContent),
    ).toEqual(["Note", "Tip", "Important", "Warning", "Caution"]);
    expect(role<HTMLButtonElement>("remove").textContent).toBe(
      commandLabel("alert.remove"),
    );
    expect(role<HTMLButtonElement>("remove").className).not.toContain("danger");
  });

  it("changing the type rewrites > [!TYPE] and the block's label", () => {
    const select = role<HTMLSelectElement>("type");
    select.value = "WARNING";
    select.dispatchEvent(new Event("change", { bubbles: true }));

    expect(editor.getMarkdown()).toBe(
      "Intro\n\n> [!WARNING]\n> Remember this.\n\nOutro",
    );
    const label = () =>
      editor.view.dom.querySelector(".github-alert-label")?.textContent;
    expect(label()).toBe("Warning");
    expect(cardShown()).toBe(true);

    select.value = "NOTE";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    expect(label()).toBe("Note");
  });

  it("Remove callout unwraps it: the text stays as a paragraph; undo restores", () => {
    role<HTMLButtonElement>("remove").click();
    expect(posOfType("githubAlert")).toBe(-1);
    expect(editor.getMarkdown()).toBe("Intro\n\nRemember this.\n\nOutro");
    expect(cardShown()).toBe(false);

    editor.commands.undo();
    expect(editor.getMarkdown()).toBe(CALLOUT);
  });
});

describe("keyboard and on-block entry points", () => {
  it("Alt+Enter opens the callout card with focus in it; Escape closes it", async () => {
    editor = createEditor(CALLOUT);
    focusEditor();
    caretAt(posOfText("Remember", 2));
    keydown(editor.view.dom, { key: "Escape" });
    expect(cardShown()).toBe(false);

    keydown(editor.view.dom, { key: "Enter", altKey: true });
    expect(cardShown()).toBe(true);
    expect(document.activeElement).toBe(role("type"));
    await settle();
    expect(cardShown()).toBe(true);

    keydown(role("type"), { key: "Escape" });
    expect(cardShown()).toBe(false);
    expect(editor.view.hasFocus()).toBe(true);
    expect(editor.getMarkdown()).toBe(CALLOUT);
  });

  it("stays closed after Escape until the cursor leaves the block", () => {
    editor = createEditor(CALLOUT);
    focusEditor();
    caretAt(posOfText("Remember", 2));
    keydown(editor.view.dom, { key: "Escape" });
    caretAt(posOfText("Remember", 1));
    expect(cardShown()).toBe(false);

    caretAt(posOfText("Intro", 1));
    caretAt(posOfText("Remember", 1));
    expect(cardShown()).toBe(true);
  });

  it("Alt+Enter on a range in the callout collapses it so the card can show", () => {
    editor = createEditor(CALLOUT);
    focusEditor();
    const from = posOfText("Remember");
    editor.view.dispatch(
      editor.state.tr.setSelection(
        TextSelection.create(editor.state.doc, from, from + 5),
      ),
    );
    keydown(editor.view.dom, { key: "Enter", altKey: true });
    expect(editor.state.selection.empty).toBe(true);
    expect(cardShown()).toBe(true);
  });

  it("Alt+Enter outside a code block or callout does nothing", () => {
    editor = createEditor(CODE);
    focusEditor();
    caretAt(posOfText("Intro", 1));
    keydown(editor.view.dom, { key: "Enter", altKey: true });
    expect(cardShown()).toBe(false);
    expect(document.activeElement).not.toBe(languageInput());
    expect(editor.getMarkdown()).toBe(CODE);
  });

  it("Alt+Enter in a code block focuses its toolbar's language select", () => {
    editor = createEditor(CODE);
    focusEditor();
    caretAt(posOfText("const", 2));
    keydown(editor.view.dom, { key: "Enter", altKey: true });

    expect(document.activeElement).toBe(languageInput());
    expect(cardShown()).toBe(false);
    expect(
      editor.view.dom
        .querySelector(".code-block-ui")
        ?.classList.contains("code-block-ui-engaged"),
    ).toBe(true);
    languageInput().blur();
    expect(
      editor.view.dom
        .querySelector(".code-block-ui")
        ?.classList.contains("code-block-ui-engaged"),
    ).toBe(false);
  });

  it("the callout's More chip opens the card", () => {
    editor = createEditor(CALLOUT);
    focusEditor();
    caretAt(posOfText("Outro", 1));
    const chip = editor.view.dom.querySelector<HTMLButtonElement>(
      ".github-alert-properties",
    )!;
    expect(chip.getAttribute("aria-label")).toBe("Callout properties");
    chip.click();

    expect(cardShown()).toBe(true);
    expect(document.activeElement).toBe(role("type"));
  });

  it("a press on the card's buttons or padding keeps focus in the editor", () => {
    editor = createEditor(CALLOUT);
    focusEditor();
    caretAt(posOfText("Remember", 2));
    const press = (target: Element): MouseEvent => {
      const event = new MouseEvent("mousedown", {
        bubbles: true,
        cancelable: true,
      });
      target.dispatchEvent(event);
      return event;
    };
    expect(press(role("remove")).defaultPrevented).toBe(true);
    expect(press(card()!).defaultPrevented).toBe(true);
    // The Type field still takes focus.
    expect(press(role("type")).defaultPrevented).toBe(false);
  });
});

describe("block.properties editor command", () => {
  it("is enabled in a code block or callout; a callout opens the card, a code block focuses its language select", async () => {
    const { getEditorCommand, runEditorCommand } =
      await import("../../../webview/core/editorCommands");
    editor = createEditor(`${CODE}\n\n${CALLOUT}`);
    focusEditor();
    caretAt(posOfText("Intro", 1));
    const command = getEditorCommand("block.properties");
    expect(command?.label).toBe("Block properties");
    expect(command?.isEnabled?.(editor)).toBe(false);

    caretAt(posOfText("const", 2));
    expect(command?.isEnabled?.(editor)).toBe(true);
    runEditorCommand("block.properties", editor);
    expect(document.activeElement).toBe(languageInput());
    expect(cardShown()).toBe(false);

    caretAt(posOfText("Remember", 2));
    keydown(editor.view.dom, { key: "Escape" });
    expect(cardShown()).toBe(false);
    expect(command?.isEnabled?.(editor)).toBe(true);
    runEditorCommand("block.properties", editor);
    expect(cardShown()).toBe(true);
    expect(document.activeElement).toBe(role("type"));
  });

  it("opens the callout card when the block handle has selected the callout", async () => {
    const { runEditorCommand } =
      await import("../../../webview/core/editorCommands");
    const { NodeSelection } = await import("@tiptap/pm/state");
    editor = createEditor(CALLOUT);
    focusEditor();
    editor.view.dispatch(
      editor.state.tr.setSelection(
        NodeSelection.create(editor.state.doc, posOfType("githubAlert")),
      ),
    );
    runEditorCommand("block.properties", editor);
    expect(cardShown()).toBe(true);
    expect(document.activeElement).toBe(role("type"));
    expect(editor.getMarkdown()).toBe(CALLOUT);
  });
});

describe("alert.remove and codeBlock.remove commands unwrap like the card", () => {
  it("alert.remove unwraps the whole callout from a cursor in any paragraph", () => {
    editor = createEditor("Intro\n\n> [!TIP]\n> First.\n>\n> Second.\n\nOutro");
    focusEditor();
    caretAt(posOfText("Second", 2));
    runEditorCommand("alert.remove", editor);
    expect(posOfType("githubAlert")).toBe(-1);
    expect(editor.getMarkdown()).toBe("Intro\n\nFirst.\n\nSecond.\n\nOutro");
    editor.commands.undo();
    expect(posOfType("githubAlert")).not.toBe(-1);
  });

  it("codeBlock.remove turns each line into a paragraph", () => {
    editor = createEditor("Intro\n\n```\nalpha\nbeta\n```\n\nOutro");
    focusEditor();
    caretAt(posOfText("beta", 1));
    runEditorCommand("codeBlock.remove", editor);
    expect(editor.getMarkdown()).toBe("Intro\n\nalpha\n\nbeta\n\nOutro");
    expect(editor.state.selection.$from.parent.textContent).toBe("beta");
  });
});
