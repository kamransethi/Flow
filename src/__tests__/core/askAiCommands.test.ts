/**
 * @jest-environment jsdom
 *
 * selection.askAi opens the custom refine input and sends the right text and
 * range once an instruction is submitted.
 */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { MessageType } from "../../shared/messageTypes";
import {
  getEditorCommand,
  runEditorCommand,
} from "../../webview/core/editorCommands";
import "../../webview/core/builtinCommands";
import {
  dismissAiRefineStatus,
  initAiRefineUI,
} from "../../webview/features/aiRefineUI";
import { installDialogPolyfill } from "../helpers/dialogPolyfill";

installDialogPolyfill();

const tick = () => new Promise((r) => setTimeout(r, 0));
const dialog = (): HTMLElement | null => document.querySelector(".ui-dialog");

let editor: Editor;
const posted: Array<Record<string, unknown>> = [];

function createEditor(html: string): Editor {
  return new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [StarterKit],
    content: html,
  });
}

function posOf(text: string): number {
  let found = -1;
  editor.state.doc.descendants((node, pos) => {
    if (found === -1 && node.isText && node.text?.includes(text)) {
      found = pos + (node.text.indexOf(text) ?? 0);
    }
    return found === -1;
  });
  return found;
}

async function submitInstruction(instruction: string): Promise<void> {
  const textarea = dialog()!.querySelector("textarea")!;
  textarea.value = instruction;
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
  dialog()!.querySelector<HTMLButtonElement>(".ui-button-primary")!.click();
  await tick();
}

// ProseMirror measures the caret with Range geometry when focus scrolls the
// selection into view, and jsdom does not implement it.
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
  posted.length = 0;
  initAiRefineUI({
    postMessage: (m: Record<string, unknown>) => posted.push(m),
  });
  dismissAiRefineStatus();
});

afterEach(() => {
  editor?.destroy();
  document.body.innerHTML = "";
});

describe("selection.askAi", () => {
  it("refines exactly the selected text", async () => {
    editor = createEditor("<p>Make this better</p>");
    const from = posOf("this");
    editor.commands.setTextSelection({ from, to: from + 4 });

    runEditorCommand("selection.askAi", editor);
    await submitInstruction("formal");

    expect(posted[0]).toMatchObject({
      type: MessageType.AI_REFINE,
      mode: "custom:formal",
      selectedText: "this",
      from,
      to: from + 4,
    });
  });

  it("does nothing for a collapsed selection", () => {
    editor = createEditor("<p>Make this better</p>");
    editor.commands.setTextSelection(posOf("this"));

    runEditorCommand("selection.askAi", editor);

    expect(dialog()).toBeNull();
    expect(getEditorCommand("selection.askAi")?.isEnabled?.(editor)).toBe(
      false,
    );
  });
});
