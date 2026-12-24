/** @jest-environment jsdom */

import { act } from "react";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import Highlight from "@tiptap/extension-highlight";
import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from "@tiptap/extension-table";
import { NodeSelection } from "@tiptap/pm/state";
import { CellSelection } from "@tiptap/pm/tables";
import { createFloatingFormattingBar } from "../../../webview/BubbleMenuView";
import { setAiState } from "../../../webview/core/aiState";
import {
  commandLabel,
  type EditorCommandId,
} from "../../../webview/core/editorCommands";
import {
  selectionBarMode,
  selectionBarModeFor,
} from "../../../webview/toolbar/selectionBarModel";

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock("../../../webview/core/blockMenu", () => ({
  openBlockMenu: jest.fn(),
}));
jest.mock("../../../webview/features/aiPromptsLoader", () => ({
  getCachedAiPrompts: () => [],
}));
jest.mock("../../../webview/features/contextMenuSections", () => ({
  askAiEntry: () => ({
    type: "submenu",
    label: "Ask AI",
    items: [{ type: "item", label: "Custom…", onSelect: jest.fn() }],
  }),
}));

const imageRun = jest.fn(() => true);
jest.mock("../../../webview/features/image/contextMenu", () => ({
  isExternalImage: (src: string) => src.startsWith("http"),
  imageEditActions: () => [
    { id: "image.rename", label: "Rename", icon: "edit", run: imageRun },
    {
      id: "image.replace",
      label: "Replace…",
      icon: "repo-push",
      run: imageRun,
    },
    { id: "image.refresh", label: "Refresh", icon: "sync", run: imageRun },
  ],
  imageRevealActions: () => [
    {
      id: "image.revealInOs",
      label: "Show in Finder",
      icon: "folder-opened",
      run: imageRun,
    },
  ],
  imageAskActions: () => [
    { id: "image.explain", label: "Explain", icon: "comment", run: imageRun },
  ],
}));

let editor: Editor;
let bar: HTMLElement;

function create(content: string): void {
  document.body.innerHTML = "";
  editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [
      StarterKit,
      Highlight,
      Image,
      Table,
      TableRow,
      TableHeader,
      TableCell,
    ],
    content,
  });
  const controller = createFloatingFormattingBar();
  act(() => controller.attach(editor));
  bar = controller.element;
  document.body.appendChild(bar);
}

function select(setup: () => void): void {
  act(() => {
    setup();
  });
}

const groupIds = (): string[] =>
  Array.from(bar.querySelectorAll(".toolbar-group")).map((g) =>
    g.className.replace("toolbar-group toolbar-group-", ""),
  );

const labels = (): string[] =>
  Array.from(bar.querySelectorAll("button")).map(
    (b) => b.getAttribute("aria-label") ?? "",
  );

const click = (el: Element) => act(() => (el as HTMLElement).click());

beforeEach(() => {
  setAiState({ text: true, vision: true });
});

afterEach(() => {
  act(() => editor.destroy());
  jest.clearAllMocks();
});

describe("selectionBarModeFor", () => {
  it("picks the bar from the selection", () => {
    create("<p>Hello world</p>");
    expect(selectionBarMode(editor)).toBeNull();

    select(() => editor.commands.setTextSelection({ from: 1, to: 6 }));
    expect(selectionBarMode(editor)).toBe("text");

    expect(selectionBarModeFor(editor.state.selection)).toBe("text");
  });

  it("shows no bar for a collapsed cursor in a table", () => {
    create(
      "<table><tr><td><p>One</p></td><td><p>Two</p></td></tr></table><p>Out</p>",
    );
    select(() => editor.commands.setTextSelection(4));
    expect(selectionBarMode(editor)).toBeNull();
  });

  it("shows the table bar for a cell selection", () => {
    create("<table><tr><td><p>One</p></td><td><p>Two</p></td></tr></table>");
    select(() => {
      const $a = editor.state.doc.resolve(2);
      const $b = editor.state.doc.resolve(9);
      editor.view.dispatch(
        editor.state.tr.setSelection(new CellSelection($a, $b)),
      );
    });
    expect(selectionBarMode(editor)).toBe("table");
  });

  it("shows the image bar for a selected image and nothing for other nodes", () => {
    create('<p>Hi</p><img src="a.png" alt="a" /><hr />');
    let imagePos = -1;
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === "image") imagePos = pos;
    });
    select(() =>
      editor.view.dispatch(
        editor.state.tr.setSelection(
          NodeSelection.create(editor.state.doc, imagePos),
        ),
      ),
    );
    expect(selectionBarMode(editor)).toBe("image");

    select(() =>
      editor.view.dispatch(
        editor.state.tr.setSelection(
          NodeSelection.create(editor.state.doc, imagePos + 1),
        ),
      ),
    );
    expect(selectionBarMode(editor)).toBeNull();
  });
});

describe("text selection bar", () => {
  beforeEach(() => {
    create("<p>Hello world</p>");
    select(() => editor.commands.setTextSelection({ from: 1, to: 6 }));
  });

  const TEXT_BAR = [
    "Turn into",
    commandLabel("format.bold"),
    commandLabel("format.italic"),
    commandLabel("format.underline"),
    commandLabel("format.strike"),
    commandLabel("format.code"),
    commandLabel("link.edit"),
    commandLabel("format.highlight"),
    commandLabel("format.colour"),
  ];

  it("offers Turn into, formatting, link, highlight, colour, Ask AI and Copy as Markdown", () => {
    expect(labels()).toEqual([
      ...TEXT_BAR,
      commandLabel("selection.askAi"),
      commandLabel("markdown.copy"),
    ]);
    expect(groupIds()).toEqual(["turnInto", "format", "askAi", "clipboard"]);
  });

  it("drops Ask AI while text AI is off, live, and never shows Ask agent", () => {
    act(() => setAiState({ text: false, vision: true }));
    expect(labels()).toEqual([...TEXT_BAR, commandLabel("markdown.copy")]);
    expect(labels().join("|")).not.toContain("Ask agent");
    act(() => setAiState({ text: true, vision: true }));
    expect(labels()).toContain(commandLabel("selection.askAi"));
  });

  it("toggles Highlight on the selection", () => {
    const highlight = bar.querySelector<HTMLButtonElement>(
      '[data-toolbar-item="format.highlight"]',
    )!;
    expect(highlight.getAttribute("aria-pressed")).toBe("false");
    click(highlight);
    expect(editor.isActive("highlight")).toBe(true);
  });

  it("is not a copy of the main toolbar", () => {
    const joined = labels().join("|");
    expect(joined).not.toContain("Export");
    expect(joined).not.toContain("Settings");
    expect(joined).not.toContain("Table");
  });

  it("lists Paragraph ▾'s entries plus a Lists section under Turn into", () => {
    click(bar.querySelector('[data-toolbar-item="turnInto"]')!);
    const items = Array.from(
      document.querySelectorAll('[role="menu"] .ui-menu-text'),
    ).map((el) => el.textContent);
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
      "list.bullet",
      "list.ordered",
      "list.task",
    ];
    expect(items).toEqual(ids.map((id) => commandLabel(id)));
    const sections = Array.from(
      document.querySelectorAll('[role="menu"] .ui-menu-label'),
    ).map((el) => el.textContent);
    expect(sections).toEqual(["Callouts", "Lists"]);
  });
});

describe("table selection bar", () => {
  beforeEach(() => {
    create(
      "<table><tr><th><p>A</p></th><th><p>B</p></th></tr><tr><td><p>1</p></td><td><p>2</p></td></tr></table>",
    );
    select(() => {
      editor.view.dispatch(
        editor.state.tr.setSelection(
          new CellSelection(
            editor.state.doc.resolve(2),
            editor.state.doc.resolve(7),
          ),
        ),
      );
    });
  });

  it("offers Row, Column and Table (Sort lives under Table) in its own group", () => {
    expect(groupIds()).toEqual(["table"]);
    expect(labels()).toEqual(["Row", "Column", "Table"]);
  });

  it("names what each Row action touches on hover and marks Delete as danger", () => {
    click(bar.querySelector('[data-toolbar-item="row"]')!);
    const popover = document.querySelector(".toolbar-actions-popover")!;
    const buttons = Array.from(popover.querySelectorAll("button"));
    const name = (b: HTMLButtonElement) => b.getAttribute("aria-label");
    expect(buttons.map(name)).toContain("Delete current row");
    const del = buttons.find((b) => name(b) === "Delete current row")!;
    expect(del.className).toContain("ui-icon-button-danger");
  });

  it("runs the row action on the table", () => {
    const rows = () => editor.state.doc.firstChild!.childCount;
    expect(rows()).toBe(2);
    click(bar.querySelector('[data-toolbar-item="row"]')!);
    const del = Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        ".toolbar-actions-popover button",
      ),
    ).find((b) => b.getAttribute("aria-label") === "Delete current row")!;
    click(del);
    expect(rows()).toBe(1);
  });
});

describe("image selection bar", () => {
  beforeEach(() => {
    create('<p>Hi</p><img src="pic.png" alt="pic" />');
    let imagePos = -1;
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === "image") imagePos = pos;
    });
    select(() =>
      editor.view.dispatch(
        editor.state.tr.setSelection(
          NodeSelection.create(editor.state.doc, imagePos),
        ),
      ),
    );
  });

  it("offers Size, Rename, Replace, Reveal, Ask AI and Delete in their own groups", () => {
    expect(labels()).toEqual([
      "Size",
      "Rename",
      "Replace…",
      "Show in Finder",
      commandLabel("selection.askAi"),
      commandLabel("block.delete"),
    ]);
    expect(groupIds()).toEqual(["image", "askAi", "imageActions"]);
  });

  it("drops Ask AI while vision AI is off, even with text AI on", () => {
    act(() => setAiState({ text: true, vision: false }));
    expect(labels()).not.toContain(commandLabel("selection.askAi"));
    expect(groupIds()).toEqual(["image", "imageActions"]);
  });

  it("offers Original, Fit width and Custom sizes", () => {
    click(bar.querySelector('[data-toolbar-item="imageSize"]')!);
    const items = Array.from(
      document.querySelectorAll('[role="menu"] .ui-menu-text'),
    ).map((el) => el.textContent);
    expect(items).toEqual(["Original", "Fit width", "Custom…"]);
  });

  it("deletes the image in the danger style", () => {
    const del = bar.querySelector<HTMLButtonElement>(
      '[data-toolbar-item="image.delete"]',
    )!;
    expect(del.className).toContain("ui-button-danger");
    click(del);
    let images = 0;
    editor.state.doc.descendants((node) => {
      if (node.type.name === "image") images++;
    });
    expect(images).toBe(0);
  });

  it("runs Rename through the shared image action", () => {
    click(bar.querySelector('[data-toolbar-item="image.rename"]')!);
    expect(imageRun).toHaveBeenCalledTimes(1);
  });
});
