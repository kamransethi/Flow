/** @jest-environment jsdom */
/**
 * Spec 250 FR-009: the slash range contract is dispatcher-owned. Every command
 * enumerated from the live slash registry runs through `runBlockMenuCommand`
 * with `/xyz` text + a range; the trigger is gone on confirm and cancel, the
 * following block survives (no double delete), and self commands keep the text
 * when validation rejects.
 */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from "@tiptap/extension-table";
import { TextSelection } from "@tiptap/pm/state";
import { DialogSystem } from "../../webview/core/dialogSystem";
import { runBlockMenuCommand } from "../../webview/core/blockMenu";
import {
  getEditorCommand,
  listEditorCommands,
} from "../../webview/core/editorCommands";
import {
  LinkedContentNode,
  LinkedContentTableNode,
} from "../../webview/extensions/LinkedContentNode";
import {
  ObsidianCommentBlock,
  ObsidianCommentInline,
} from "../../webview/extensions/obsidianComment";
import {
  HtmlCommentBlock,
  HtmlCommentInline,
} from "../../webview/extensions/htmlComment";
import { MessageType } from "../../shared/messageTypes";
import { closeEmojiPicker } from "../../webview/features/emojiPicker";

jest.mock("../../webview/core/linkDialog", () => ({
  showLinkDialog: jest.fn(),
}));
jest.mock("../../webview/features/panelsInsert", () => ({
  showPanelsInsertDialog: jest.fn(),
}));
jest.mock("../../webview/components/FileSearchPicker", () => ({
  FileSearchPicker: class {
    destroy(): void {}
    search(): void {}
    handleKeyDown(): boolean {
      return false;
    }
  },
}));

// Load every command owner (the registry loads implementations lazily).
import "../../webview/features/tableInsert";
import "../../webview/features/image/picker";
import "../../webview/extensions/CommandRegistry";
import "../../webview/core/builtinCommands";
import "../../webview/features/emojiPicker";
import "../../webview/features/keyboardShortcuts";
import "../../webview/features/aiRefineUI";
import "../../webview/features/gitSync/gitSyncToolbar";
import "../../webview/core/appCommands";
import "../../webview/features/aboutDialog";
import "../../webview/extensions/blockPropertiesCard";

let editor: Editor;
let posted: Array<Record<string, unknown>>;
let formSpy: jest.SpyInstance;

function createEditor(html = "<p>/xyz</p><p>Keep me</p>"): Editor {
  return new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [
      StarterKit,
      TaskList,
      TaskItem,
      Table,
      TableRow,
      TableCell,
      TableHeader,
      LinkedContentNode,
      LinkedContentTableNode,
      ObsidianCommentInline,
      ObsidianCommentBlock,
      HtmlCommentInline,
      HtmlCommentBlock,
    ],
    content: html,
  });
}

async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function slashRange(text = "/xyz"): { from: number; to: number } {
  let found: { from: number; to: number } | null = null;
  editor.state.doc.descendants((node, pos) => {
    if (found) return false;
    if (node.isText && node.text?.includes(text)) {
      const offset = node.text.indexOf(text);
      found = { from: pos + offset, to: pos + offset + text.length };
      return false;
    }
    return true;
  });
  if (!found) throw new Error("slash trigger not found");
  return found;
}

function dismissWorkspacePicker(): void {
  for (const input of Array.from(
    document.querySelectorAll<HTMLInputElement>(".file-link-picker input"),
  )) {
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  }
}

beforeAll(() => {
  const empty = {
    length: 0,
    item: () => null,
    [Symbol.iterator]: [][Symbol.iterator],
  };
  Range.prototype.getClientRects = () => empty as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
});

beforeEach(() => {
  posted = [];
  (window as unknown as { vscode: unknown }).vscode = {
    postMessage: (msg: Record<string, unknown>) => posted.push(msg),
  };
  formSpy = jest.spyOn(DialogSystem, "form");
});

afterEach(() => {
  dismissWorkspacePicker();
  editor?.destroy();
  formSpy.mockRestore();
  document.body.innerHTML = "";
  document.head.innerHTML = "";
  delete (window as unknown as { vscode?: unknown }).vscode;
});

describe("slash command contract (registry-enumerated)", () => {
  const slashIds = listEditorCommands({ surface: "slash" }).map((m) => m.id);

  it("enumerates every slash-surface command from the live registry", () => {
    expect(slashIds.length).toBeGreaterThanOrEqual(29);
    for (const id of slashIds) {
      expect({
        id,
        registered: getEditorCommand(id as never) !== undefined,
      }).toEqual({
        id,
        registered: true,
      });
    }
  });

  it.each(["confirm", "cancel"] as const)(
    "removes the trigger and keeps the following block on %s for every slash command",
    async (mode) => {
      formSpy.mockResolvedValue(
        mode === "confirm" ? { author: "Dana", text: "Check this" } : null,
      );
      for (const id of slashIds) {
        editor = createEditor();
        const range = slashRange();
        editor.commands.setTextSelection(range.to);
        runBlockMenuCommand(editor, id as never, { range });
        await flush();
        const text = editor.state.doc.textContent;
        expect({ id, mode, leaked: text.includes("/xyz") }).toEqual({
          id,
          mode,
          leaked: false,
        });
        expect({ id, mode, kept: text.includes("Keep me") }).toEqual({
          id,
          mode,
          kept: true,
        });
        if (id === "reviewComment.insert" && mode === "confirm") {
          const types: string[] = [];
          editor.state.doc.descendants((node) => {
            if (node.type.name.startsWith("obsidianComment")) {
              types.push(node.type.name);
            }
            return true;
          });
          expect({ id, types }).toEqual({
            id,
            types: ["obsidianCommentBlock"],
          });
          expect(editor.state.doc.firstChild?.type.name).toBe(
            "obsidianCommentBlock",
          );
        }
        closeEmojiPicker();
        editor.destroy();
        editor = undefined as never;
        document.body.innerHTML = "";
      }
    },
  );

  it("keeps the slash text and notifies when validation rejects", async () => {
    formSpy.mockResolvedValue({ author: "Dana", text: "Check this" });
    editor = createEditor("<pre><code>/xyz</code></pre><p>Keep me</p>");
    const range = slashRange();
    editor.view.dispatch(
      editor.state.tr.setSelection(
        TextSelection.create(editor.state.doc, range.from, range.to),
      ),
    );
    runBlockMenuCommand(editor, "reviewComment.insert", { range });
    await flush();
    expect(formSpy).not.toHaveBeenCalled();
    expect(editor.state.doc.textContent).toContain("/xyz");
    expect(
      posted
        .filter((m) => m.type === MessageType.SHOW_STATUS)
        .map((m) => String(m.message))
        .join(" "),
    ).toMatch(/code/i);
  });

  it("file.link and image.workspaceSearch consume the trigger before opening the picker", () => {
    for (const id of ["file.link", "image.workspaceSearch"] as const) {
      editor = createEditor();
      const range = slashRange();
      editor.commands.setTextSelection(range.to);
      runBlockMenuCommand(editor, id, { range });
      expect({ id, text: editor.state.doc.textContent }).toEqual({
        id,
        text: "Keep me",
      });
      expect(
        document.querySelectorAll(".file-link-picker input").length,
      ).toBeGreaterThan(0);
      dismissWorkspacePicker();
      closeEmojiPicker();
      editor.destroy();
      editor = undefined as never;
      document.body.innerHTML = "";
    }
  });
});
