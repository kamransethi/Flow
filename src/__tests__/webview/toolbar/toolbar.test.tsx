/** @jest-environment jsdom */

import { act } from "react";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";
import { setAiState } from "../../../webview/core/aiState";
import { emitExtensionEvent } from "../../../webview/core/extensionEventBus";
import {
  commandLabel,
  registerEditorCommand,
  runEditorCommand,
  type EditorCommandId,
} from "../../../webview/core/editorCommands";
import { openBlockMenu } from "../../../webview/core/blockMenu";
import { createFormattingToolbar } from "../../../webview/BubbleMenuView";
import { toolbarTooltip } from "../../../webview/toolbar/components/ToolbarControl";
import { LONG_PRESS_MS } from "../../../webview/utils/longPress";

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock("../../../webview/core/blockMenu", () => ({
  openBlockMenu: jest.fn(() => ({ close: jest.fn() })),
}));

jest.mock("../../../webview/features/aiPromptsLoader", () => ({
  getCachedAiPrompts: () => [],
}));

jest.mock("../../../webview/features/contextMenuSections", () => ({
  askAiEntry: () => ({
    type: "submenu",
    label: "Ask AI",
    items: [
      { type: "item", label: "Custom…", onSelect: jest.fn() },
      { type: "separator" },
      { type: "item", label: "Improve writing", onSelect: jest.fn() },
    ],
  }),
}));

/** Commands other modules register (Git sync, file and view commands). */
const runs: Record<string, jest.Mock> = {};
let propertiesOpen = false;
function stubCommand(id: EditorCommandId, isActive?: () => boolean): void {
  runs[id] = jest.fn();
  registerEditorCommand({ id, isActive, run: () => runs[id]() });
}

let editor: Editor;
let toolbar: HTMLElement;

function mount(): void {
  act(() => {
    toolbar = createFormattingToolbar(editor);
    document.body.appendChild(toolbar);
  });
}

const row = (): HTMLElement => toolbar.querySelector(".toolbar-row")!;

const button = (id: string): HTMLButtonElement =>
  row().querySelector<HTMLButtonElement>(`[data-toolbar-item="${id}"]`)!;

const itemsIn = (selector: string): string[] =>
  Array.from(
    row().querySelectorAll<HTMLButtonElement>(
      `${selector} [data-toolbar-item]`,
    ),
  ).map((b) => b.dataset.toolbarItem ?? "");

function menuLabels(): string[] {
  return Array.from(
    document.querySelectorAll('[role="menu"] .ui-menu-text'),
  ).map((el) => el.textContent ?? "");
}

function click(el: HTMLElement): void {
  act(() => el.click());
}

beforeEach(() => {
  document.body.innerHTML = "";
  window.__docDirty = false;
  propertiesOpen = false;
  setAiState({ text: false, vision: false });
  (window as unknown as { vscode: unknown }).vscode = {
    postMessage: jest.fn(),
  };
  stubCommand("export.git");
  stubCommand("file.openAsText");
  stubCommand("file.copyLink");
  stubCommand("file.copyLinkAndOpen");
  stubCommand("view.pageView");
  stubCommand("view.present");
  stubCommand("view.toggleProperties", () => propertiesOpen);
  editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [StarterKit, Highlight],
    content: "<p>Hello world</p>",
  });
});

afterEach(() => {
  act(() => editor.destroy());
  delete (window as unknown as { vscode?: unknown }).vscode;
  delete window.saveDocument;
  jest.clearAllMocks();
  jest.useRealTimers();
});

describe("main toolbar layout (FR-001, FR-002)", () => {
  it("lays out File, History, Text style, Colour, Blocks and Insert with AI off", () => {
    mount();
    const groups = Array.from(
      row().querySelectorAll(".toolbar-groups > .toolbar-group"),
    ).map((g) => g.getAttribute("aria-label"));
    expect(groups).toEqual([
      "File",
      "History",
      "Text style",
      "Colour",
      "Blocks",
      "Insert",
    ]);
    expect(itemsIn(".toolbar-groups")).toEqual([
      "save",
      "export.git",
      "export",
      "history.undo",
      "history.redo",
      "paragraph",
      "format.bold",
      "format.italic",
      "format.underline",
      "format.strike",
      "format.code",
      "format.highlight",
      "colour",
      "list.bullet",
      "list.ordered",
      "list.task",
      "blockquote.toggle",
      "codeBlock.plaintext",
      "link.edit",
      "image.hostPicker",
      "table",
      "insert",
    ]);
  });

  it("shows a caption under each ribbon group", () => {
    mount();
    const captions = Array.from(
      row().querySelectorAll(".toolbar-group-caption"),
    ).map((el) => el.textContent);
    expect(captions).toEqual([
      "File",
      "History",
      "Style",
      "Colour",
      "Blocks",
      "Insert",
      "View",
    ]);
    act(() => setAiState({ text: true, vision: false }));
    expect(
      Array.from(row().querySelectorAll(".toolbar-group-caption")).map(
        (el) => el.textContent,
      ),
    ).toContain("Assist");
  });

  it("puts Find, Open as text, Copy link, Page view, Present, Properties and ⋯ on the right", () => {
    mount();
    expect(itemsIn(".toolbar-end")).toEqual([
      "find",
      "file.openAsText",
      "file.copyLink",
      "view.pageView",
      "view.present",
      "view.toggleProperties",
      "more",
    ]);
  });

  it("adds Ask AI after Insert while text AI is on, live", () => {
    mount();
    expect(button("askAi")).toBeNull();
    act(() => setAiState({ text: true, vision: false }));
    expect(itemsIn(".toolbar-groups").slice(-2)).toEqual(["insert", "askAi"]);
    expect(button("askAi").textContent).toContain(
      commandLabel("selection.askAi"),
    );
    act(() => setAiState({ text: false, vision: false }));
    expect(button("askAi")).toBeNull();
  });

  it("labels Paragraph, + Insert, Ask AI and Find; everything else is icon-only", () => {
    setAiState({ text: true, vision: false });
    mount();
    const labelled = Array.from(
      row().querySelectorAll<HTMLButtonElement>("[data-toolbar-item]"),
    )
      .filter((b) => b.querySelector(".ui-button-label"))
      .map((b) => b.dataset.toolbarItem);
    expect(labelled).toEqual(["paragraph", "insert", "askAi", "find"]);
  });

  it("renders every button with the shared control classes", () => {
    mount();
    const classes = Array.from(row().querySelectorAll("button")).map(
      (b) => b.className,
    );
    expect(classes.every((c) => /ui-(icon-)?button/.test(c))).toBe(true);
  });

  it("takes labels and shortcuts from the registry and shows no » while nothing is hidden", () => {
    mount();
    const bold = button("format.bold");
    expect(bold.getAttribute("aria-label")).toBe(commandLabel("format.bold"));
    expect(bold.hasAttribute("title")).toBe(false);
    expect(button("colour").getAttribute("aria-label")).toBe(
      commandLabel("format.colour"),
    );
    expect(button("overflow")).toBeNull();
  });
});

describe("tooltips (FR-008)", () => {
  it("names the label and shortcut, or the reason while disabled", () => {
    expect(toolbarTooltip({ label: "Bold", shortcut: "⌘B" })).toBe("Bold (⌘B)");
    expect(
      toolbarTooltip({
        label: "Save",
        shortcut: "⌘S",
        disabled: true,
        disabledReason: "No unsaved changes",
      }),
    ).toBe("No unsaved changes");
  });

  it("shows the shared Tooltip on hover instead of a native title", () => {
    jest.useFakeTimers();
    mount();
    const anchor = button("format.bold").parentElement!;
    expect(anchor.className).toBe("ui-tooltip-anchor");
    act(() => {
      anchor.dispatchEvent(new MouseEvent("mouseenter"));
      jest.advanceTimersByTime(1000);
    });
    expect(document.querySelector(".ui-tooltip")?.textContent).toMatch(
      /^Bold \(.+B\)$/,
    );
  });
});

describe("Save and Save to Git (US3, FR-009)", () => {
  it("is an icon-only Save, disabled with a reason, while the document is clean", () => {
    mount();
    const save = button("save");
    expect(save.disabled).toBe(true);
    expect(save.className).toContain("ui-icon-button-md");
    expect(save.className).not.toContain("ui-icon-button-pressed");
    expect(save.querySelector(".codicon-save")).not.toBeNull();
    expect(save.textContent).toContain("No unsaved changes");
  });

  it("is enabled, highlighted and the same size while dirty, and saves", () => {
    const saveDocument = jest.fn();
    window.saveDocument = saveDocument;
    mount();
    window.__docDirty = true;
    act(() => emitExtensionEvent("documentDirtyChange", {}));
    const save = button("save");
    expect(save.disabled).toBe(false);
    expect(save.className).toContain("ui-icon-button-pressed");
    expect(save.className).toContain("ui-icon-button-md");
    expect(save.hasAttribute("aria-pressed")).toBe(false);
    expect(save.querySelector(".ui-button-label")).toBeNull();
    click(save);
    expect(saveDocument).toHaveBeenCalledTimes(1);
  });

  it("enables Save for an external draft and uses the coordinated save path", async () => {
    const drafts = await import("../../../webview/core/pendingExternalWrites");
    drafts.resetExternalDraftsForTests();
    drafts.stageExternalDraft("toolbar-draft", {
      filePath: "./diagram.bpmn",
      payload: { kind: "text", content: "<bpmn/>" },
    });
    const saveDocument = jest.fn();
    window.saveDocument = saveDocument;
    mount();
    const save = button("save");
    expect(save.disabled).toBe(false);
    click(save);
    expect(saveDocument).toHaveBeenCalledTimes(1);
    drafts.resetExternalDraftsForTests();
  });

  it("keeps Save to Git enabled, clean or dirty, and runs export.git", () => {
    mount();
    const git = button("export.git");
    expect(git.disabled).toBe(false);
    expect(git.getAttribute("aria-label")).toBe(commandLabel("export.git"));
    expect(git.querySelector(".codicon-git-commit")).not.toBeNull();
    click(git);
    expect(runs["export.git"]).toHaveBeenCalledTimes(1);
    window.__docDirty = true;
    act(() => emitExtensionEvent("documentDirtyChange", {}));
    expect(button("export.git").disabled).toBe(false);
  });

  it("lists Word and PDF in Export, without Save to Git", () => {
    mount();
    click(button("export"));
    const ids: EditorCommandId[] = ["export.word", "export.pdf"];
    expect(menuLabels()).toEqual(ids.map((id) => commandLabel(id)));
  });
});

describe("one-click actions (P4)", () => {
  it("undoes and redoes the editor history", () => {
    mount();
    act(() => {
      editor.commands.setTextSelection(12);
      editor.commands.insertContent("!");
    });
    expect(editor.getText()).toBe("Hello world!");
    click(button("history.undo"));
    expect(editor.getText()).toBe("Hello world");
    click(button("history.redo"));
    expect(editor.getText()).toBe("Hello world!");
  });

  it("toggles Highlight with one click", () => {
    mount();
    act(() => {
      editor.commands.setTextSelection({ from: 1, to: 6 });
    });
    const highlight = () => button("format.highlight");
    expect(highlight().getAttribute("aria-pressed")).toBe("false");
    click(highlight());
    expect(editor.isActive("highlight")).toBe(true);
    expect(highlight().getAttribute("aria-pressed")).toBe("true");
    click(highlight());
    expect(editor.isActive("highlight")).toBe(false);
  });

  it("opens the colour picker from Colour ▾ and from the format.colour command", () => {
    mount();
    expect(button("colour").getAttribute("aria-haspopup")).toBe("menu");
    expect(document.querySelector(".toolbar-color-menu")).toBeNull();
    act(() => runEditorCommand("format.colour", editor));
    expect(document.querySelector(".toolbar-color-menu")).not.toBeNull();
    act(() => emitExtensionEvent("toolbar:close-all"));
    expect(document.querySelector(".toolbar-color-menu")).toBeNull();
  });

  it("turns the block into a quote and a code block", () => {
    mount();
    act(() => {
      editor.commands.setTextSelection(3);
    });
    click(button("blockquote.toggle"));
    expect(editor.isActive("blockquote")).toBe(true);
    click(button("blockquote.toggle"));
    click(button("codeBlock.plaintext"));
    expect(editor.isActive("codeBlock")).toBe(true);
  });
});

describe("Paragraph menu (US4.1)", () => {
  it("names the current block and checks it in the menu", () => {
    editor.commands.setTextSelection(3);
    editor.commands.toggleHeading({ level: 2 });
    mount();
    expect(button("paragraph").textContent).toContain("Heading 2");
    click(button("paragraph"));
    const checked = Array.from(
      document.querySelectorAll(
        '[role="menuitemradio"][aria-checked="true"] .ui-menu-text',
      ),
    ).map((el) => el.textContent);
    expect(checked).toEqual(["Heading 2"]);
  });

  it("lists Paragraph, Heading 1 to 5, Quote, Code block, then Callouts", () => {
    mount();
    click(button("paragraph"));
    const ids: EditorCommandId[] = [
      "paragraph.set",
      "heading.toggle1",
      "heading.toggle2",
      "heading.toggle3",
      "heading.toggle4",
      "heading.toggle5",
      "blockquote.toggle",
      "codeBlock.plaintext",
      "alert.toggleNote",
      "alert.toggleTip",
      "alert.toggleImportant",
      "alert.toggleWarning",
      "alert.toggleCaution",
    ];
    expect(menuLabels()).toEqual(ids.map((id) => commandLabel(id)));
    const sections = Array.from(
      document.querySelectorAll('[role="menu"] .ui-menu-label'),
    ).map((el) => el.textContent);
    expect(sections).toEqual(["Callouts"]);
  });

  it("offers Remove code block only inside a code block", () => {
    editor.commands.setTextSelection(3);
    editor.commands.setCodeBlock();
    mount();
    expect(button("paragraph").textContent).toContain(
      commandLabel("codeBlock.plaintext"),
    );
    click(button("paragraph"));
    // Spec 139: both removals read "Turn into paragraph", so count instead of
    // comparing labels: only the code-block one is offered here.
    expect(
      menuLabels().filter((l) => l === commandLabel("codeBlock.remove")),
    ).toHaveLength(1);
  });
});

describe("Insert", () => {
  it("opens the block menu anchored to the Insert button", () => {
    mount();
    click(button("insert"));
    expect(openBlockMenu).toHaveBeenCalledWith(
      expect.objectContaining({
        editor,
        surface: "blockMenu",
        anchor: button("insert"),
      }),
    );
  });
});

describe("right-hand cluster (US3.4)", () => {
  it("is icon-only and runs Open as text and Present", () => {
    mount();
    for (const id of [
      "file.openAsText",
      "file.copyLink",
      "view.pageView",
      "view.present",
      "view.toggleProperties",
    ]) {
      expect(button(id).className).toContain("ui-icon-button");
      expect(button(id).querySelector(".ui-button-label")).toBeNull();
    }
    click(button("file.openAsText"));
    expect(runs["file.openAsText"]).toHaveBeenCalledTimes(1);
    click(button("view.present"));
    expect(runs["view.present"]).toHaveBeenCalledTimes(1);
  });

  it("shows the Properties toggle pressed while the panel is open", () => {
    mount();
    expect(button("view.toggleProperties").getAttribute("aria-pressed")).toBe(
      "false",
    );
    propertiesOpen = true;
    click(button("view.toggleProperties"));
    expect(button("view.toggleProperties").getAttribute("aria-pressed")).toBe(
      "true",
    );
  });

  it("copies the link on click", () => {
    mount();
    click(button("file.copyLink"));
    expect(runs["file.copyLink"]).toHaveBeenCalledTimes(1);
    expect(runs["file.copyLinkAndOpen"]).not.toHaveBeenCalled();
  });

  it("copies and opens on a long press, and the click after it does not copy again", () => {
    jest.useFakeTimers();
    mount();
    const copy = button("file.copyLink");
    act(() => {
      copy.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
      jest.advanceTimersByTime(LONG_PRESS_MS);
    });
    expect(runs["file.copyLinkAndOpen"]).toHaveBeenCalledTimes(1);
    act(() => {
      copy.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
      copy.click();
    });
    expect(runs["file.copyLink"]).not.toHaveBeenCalled();
    click(copy);
    expect(runs["file.copyLink"]).toHaveBeenCalledTimes(1);
  });

  it("cancels the long press when the pointer leaves early", () => {
    jest.useFakeTimers();
    mount();
    const copy = button("file.copyLink");
    act(() => {
      copy.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
      jest.advanceTimersByTime(LONG_PRESS_MS / 2);
      copy.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
      jest.advanceTimersByTime(LONG_PRESS_MS);
    });
    expect(runs["file.copyLinkAndOpen"]).not.toHaveBeenCalled();
  });

  it("names the long press in the Copy link tooltip", () => {
    jest.useFakeTimers();
    mount();
    const anchor = button("file.copyLink").parentElement!;
    act(() => {
      anchor.dispatchEvent(new MouseEvent("mouseenter"));
      jest.advanceTimersByTime(1000);
    });
    expect(document.querySelector(".ui-tooltip")?.textContent).toBe(
      "Copy link to this file (long press: copy and open in browser)",
    );
  });
});

describe("always enabled", () => {
  it("keeps formatting enabled when the editor is not focused", () => {
    mount();
    expect(editor.view.hasFocus()).toBe(false);
    expect(button("format.bold").disabled).toBe(false);
    expect(button("list.bullet").disabled).toBe(false);
    expect(row().textContent).not.toContain("Focus editor first");
  });

  it("runs a command on the last selection without the editor being focused", () => {
    mount();
    editor.commands.setTextSelection({ from: 1, to: 6 });
    expect(editor.view.hasFocus()).toBe(false);
    click(button("format.bold"));
    expect(editor.isActive("bold")).toBe(true);
    expect(editor.state.selection.from).toBe(1);
    expect(editor.state.selection.to).toBe(6);
  });
});
