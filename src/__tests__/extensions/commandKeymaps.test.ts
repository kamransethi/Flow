/**
 * @jest-environment jsdom
 *
 * Spec 136, criteria 1-4: every EditorCommand that declares a `shortcut` is
 * bound from that metadata (one source of truth) and does not clash with the
 * default TipTap keymaps.
 *
 * Contract assumed from the spec: `src/webview/extensions/commandKeymaps.ts`
 * exports `CommandKeymaps` (a TipTap Extension) and reads `getEditorCommand`
 * / `runEditorCommand` from `../core/editorCommands`, like BlockKeymaps.
 */
import { Editor, type Extensions } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import {
  EDITOR_COMMAND_META,
  type EditorCommandId,
  type EditorCommandMeta,
  type EditorShortcut,
} from "../../shared/editorCommandMeta";
import { shortcutToKeymapKey } from "../../webview/extensions/blockKeymaps";

type WithShortcut = { id: string; shortcut: EditorShortcut };

const withShortcut = (): WithShortcut[] =>
  (EDITOR_COMMAND_META as readonly EditorCommandMeta[]).filter(
    (m): m is EditorCommandMeta & WithShortcut => !!m.shortcut,
  );

const keyOf = (m: WithShortcut): string => shortcutToKeymapKey(m.shortcut);

function groupByKey(): Map<string, WithShortcut[]> {
  const byKey = new Map<string, WithShortcut[]>();
  for (const m of withShortcut()) {
    byKey.set(keyOf(m), [...(byKey.get(keyOf(m)) ?? []), m]);
  }
  return byKey;
}

/** Key event for a ProseMirror key name such as `Mod-Shift-Alt-v` (Mod = Ctrl in jsdom). */
function eventFor(key: string): KeyboardEventInit {
  const parts = key.split("-");
  const last = parts.pop() as string;
  return {
    key: last,
    ctrlKey: parts.includes("Mod"),
    shiftKey: parts.includes("Shift"),
    altKey: parts.includes("Alt"),
    bubbles: true,
  };
}

function press(editor: Editor, init: KeyboardEventInit): boolean {
  const event = new KeyboardEvent("keydown", init);
  return (
    editor.view.someProp("handleKeyDown", (f) => f(editor.view, event)) ?? false
  );
}

describe("shortcut metadata", () => {
  it("has no two commands on one key, except the known heading set/toggle pairs", () => {
    const duplicates = [...groupByKey().entries()]
      .filter(([, list]) => list.length > 1)
      .map(([key, list]) => [key, list.map((m) => m.id).sort()]);
    expect(duplicates).toEqual([
      ["Mod-Alt-1", ["heading.set1", "heading.toggle1"]],
      ["Mod-Alt-2", ["heading.set2", "heading.toggle2"]],
      ["Mod-Alt-3", ["heading.set3", "heading.toggle3"]],
    ]);
  });
});

describe("generated command keymap", () => {
  let editor: Editor | undefined;
  const run = jest.fn();
  const enabled = new Map<string, boolean>();

  /** Fresh module graph so the extension sees the mocked command registry. */
  function load(): { CommandKeymaps: Extensions[number] } {
    jest.resetModules();
    jest.doMock("../../webview/core/editorCommands", () => ({
      getEditorCommand: (id: string) => ({
        id,
        isEnabled: () => enabled.get(id) !== false,
        run: jest.fn(),
      }),
      runEditorCommand: (id: string, ed: unknown) => run(id, ed),
    }));
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("../../webview/extensions/commandKeymaps");
  }

  function create(): Editor {
    const { CommandKeymaps } = load();
    editor = new Editor({
      element: document.body.appendChild(document.createElement("div")),
      extensions: [StarterKit, CommandKeymaps],
      content: "<p>Text</p>",
    });
    return editor;
  }

  beforeEach(() => {
    run.mockClear();
    enabled.clear();
  });
  afterEach(() => {
    editor?.destroy();
    editor = undefined;
    document.body.innerHTML = "";
    jest.dontMock("../../webview/core/editorCommands");
  });

  it("runs a command from its declared shortcut, for every command that has one", () => {
    const ed = create();
    for (const [key, list] of groupByKey()) {
      run.mockClear();
      const handled = press(ed, eventFor(key));
      const ids = list.map((m) => m.id as EditorCommandId);
      expect(`${key} handled: ${handled}`).toBe(`${key} handled: true`);
      expect(run).toHaveBeenCalledTimes(1);
      expect(ids).toContain(run.mock.calls[0][0]);
      expect(run.mock.calls[0][1]).toBe(ed);
    }
  });

  it("binds Clear formatting to Mod-\\", () => {
    const ed = create();
    expect(press(ed, { key: "\\", ctrlKey: true })).toBe(true);
    expect(run).toHaveBeenCalledWith("format.clear", ed);
  });

  it("lets the key fall through when the command is disabled", () => {
    const ed = create();
    enabled.set("format.clear", false);
    press(ed, { key: "\\", ctrlKey: true });
    expect(run).not.toHaveBeenCalledWith("format.clear", expect.anything());
  });
});

describe("clash with default TipTap keymaps", () => {
  /** Default TipTap keymap actions that a command may legitimately share. */
  const SAME_ACTION: Record<string, readonly string[]> = {
    "format.bold": ["bold"],
    "format.italic": ["italic"],
    "format.underline": ["underline"],
    "format.strike": ["strike"],
    "format.code": ["code"],
    "history.undo": ["undoRedo", "history"],
    "history.redo": ["undoRedo", "history"],
    "heading.set1": ["heading"],
    "heading.set2": ["heading"],
    "heading.set3": ["heading"],
    "heading.toggle1": ["heading"],
    "heading.toggle2": ["heading"],
    "heading.toggle3": ["heading"],
    "heading.toggle4": ["heading"],
    "heading.toggle5": ["heading"],
    "codeBlock.insertPlain": ["codeBlock"],
    "list.bullet": ["bulletList"],
    "list.ordered": ["orderedList"],
    "blockquote.set": ["blockquote"],
  };

  it("every generated key is free in the default keymaps or maps to the same action", () => {
    const editor = new Editor({
      element: document.body.appendChild(document.createElement("div")),
      extensions: [StarterKit],
      content: "<p>x</p>",
    });
    const defaults = new Map<string, string[]>();
    for (const ext of editor.extensionManager.extensions) {
      const fn = ext.config.addKeyboardShortcuts;
      if (!fn) continue;
      let keys: string[];
      try {
        keys = Object.keys(
          (fn as (this: unknown) => Record<string, unknown>).call({
            name: ext.name,
            options: ext.options,
            storage: ext.storage,
            editor,
            type:
              editor.schema.nodes[ext.name] ?? editor.schema.marks[ext.name],
            parent: undefined,
          }),
        );
      } catch {
        continue;
      }
      for (const k of keys) {
        defaults.set(k, [...(defaults.get(k) ?? []), ext.name]);
      }
    }
    editor.destroy();

    const clashes: string[] = [];
    for (const m of withShortcut()) {
      const owners = defaults.get(keyOf(m)) ?? [];
      const allowed = SAME_ACTION[m.id] ?? [];
      for (const owner of owners) {
        if (!allowed.includes(owner)) {
          clashes.push(`${m.id} (${keyOf(m)}) clashes with ${owner}`);
        }
      }
    }
    expect(clashes).toEqual([]);
  });
});
