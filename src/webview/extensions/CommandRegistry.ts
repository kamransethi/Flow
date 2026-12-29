/**
 * Author: Flux Software
 *
 * Unified Command Registry for slash-triggered commands.
 *
 * How file search works:
 *  - Typing `/link <query>` or `/file <query>` in the suggestion switches to file-search mode.
 *  - Selecting "File Link" from the block menu opens an inline file-picker overlay that sends
 *    SEARCH_FILES to the extension host and renders FILE_SEARCH_RESULTS — any file type.
 *
 * IMPORTANT: The `items()` callback in @tiptap/suggestion only receives `{ query }`.
 * Do NOT add editor/range parameters — the plugin will silently stop working.
 */

import "../core/builtinCommands";
import { Extension } from "@tiptap/core";
import { Suggestion, type SuggestionOptions } from "@tiptap/suggestion";
import { PluginKey } from "@tiptap/pm/state";
import {
  COMMAND_GROUP_LABELS,
  formatShortcut,
  registerEditorCommand,
} from "../core/editorCommands";
import { runBlockMenuCommand } from "../core/blockMenu";
import { buildCatalogue, toCommandId } from "../core/blockMenuModel";
import { createBlockMenuSearch } from "../core/uiDomBlockMenu";
import { formatLinkDisplay } from "../../shared/formatters";
import { fileCache } from "../utils/fileCache";
import { SuggestionList } from "../components/SuggestionList";
import { applyThemeScope } from "../shared/flowTheme";
import {
  FileSearchPicker,
  type FileSearchPickerFile,
} from "../components/FileSearchPicker";
import { insertLinkedText } from "../utils/pmInsert";

export interface CommandProviderItem {
  title: string;
  description: string;
  icon: string;
  group?: string;
  shortcut?: string;
  isGroupHeader?: boolean;
  command: (props: { editor: any; range: any }) => void;
  [key: string]: any;
}

// ── Inline Workspace Picker ──────────────────────────────────────────────────
// Opened when the user selects "File Link" or "Image" from the block menu.
// Positions itself at the cursor, sends SEARCH_FILES to the extension host,
// and renders FILE_SEARCH_RESULTS — any file type, gitignore-aware.

type WorkspacePickerMode = "fileLink" | "image";

function isImagePath(path: string): boolean {
  return /\.(png|jpe?g|gif|svg|webp|bmp|ico|tiff?)$/i.test(path);
}

function shouldWrapLinkInAngleBrackets(path: string): boolean {
  return /[\s<>"{}|\\^`]/.test(path);
}

function openWorkspacePicker(
  editor: any,
  insertFrom: number,
  mode: WorkspacePickerMode,
): void {
  try {
    // --- Container ---
    const container = document.createElement("div");
    container.className = "ui-block-menu ui-block-menu-inline file-link-picker";

    // --- Input ---
    const search = createBlockMenuSearch({
      label: mode === "image" ? "Search images" : "Search files",
      placeholder:
        mode === "image"
          ? "Search images or drag from Explorer…"
          : "Search files or drag from Explorer…",
    });
    const input = search.input;

    // --- Results list (rendering/search/drop target owned by FileSearchPicker) ---
    const resultEl = document.createElement("div");

    container.appendChild(search.el);
    container.appendChild(resultEl);
    document.body.appendChild(container);
    applyThemeScope(container, editor?.view?.dom ?? null);

    // --- Position near cursor ---
    const coords = editor.view.coordsAtPos(Math.max(0, insertFrom - 1));
    const { innerHeight, innerWidth } = window;
    const popH = 300;
    const popW = 320;
    const top =
      coords.bottom + popH > innerHeight
        ? coords.top - popH
        : coords.bottom + 4;
    const left = Math.min(coords.left, innerWidth - popW - 8);
    container.style.top = `${top}px`;
    container.style.left = `${left}px`;

    function insertItem(file: FileSearchPickerFile) {
      if (mode === "image") {
        editor
          .chain()
          .focus()
          .insertContentAt(insertFrom, [
            {
              type: "image",
              attrs: {
                src: file.path,
                alt: formatLinkDisplay(file.filename),
              },
            },
            { type: "text", text: " " },
          ])
          .run();
        cleanup();
        return;
      }

      const href = shouldWrapLinkInAngleBrackets(file.path)
        ? `<${file.path}>`
        : file.path;

      insertLinkedText(editor, insertFrom, formatLinkDisplay(file.filename), {
        href,
      });
      cleanup();
    }

    const picker = new FileSearchPicker({
      resultsHost: resultEl,
      mode,
      variant: "popup",
      icon: mode === "image" ? "file-media" : "file",
      onSelect: insertItem,
    });

    function cleanup() {
      picker.destroy();
      container.remove();
      document.removeEventListener("mousedown", outsideClick, true);
    }

    function outsideClick(e: MouseEvent) {
      if (!container.contains(e.target as Node)) cleanup();
    }

    input.addEventListener("input", () => {
      picker.search(input.value.trim());
    });

    input.addEventListener("keydown", (e) => {
      if (picker.handleKeyDown(e)) {
        e.preventDefault();
      } else if (e.key === "Escape") {
        cleanup();
      }
    });

    document.addEventListener("mousedown", outsideClick, true);

    picker.search("");
    input.focus();
  } catch (error) {
    console.error("[Flow] Error opening workspace picker:", error);
  }
}

// ── Block command list ────────────────────────────────────────────────────────
// Derived from the command registry (ADR 0013): labels, descriptions, icons and
// shortcuts are written once in `shared/editorCommandMeta.ts`.

/**
 * The slash catalogue. Without a query the items follow the block menu's
 * groups; with a query they are one list ranked best match first.
 */
export function makeBlockItems(query = ""): CommandProviderItem[] {
  const items: CommandProviderItem[] = [];
  for (const section of buildCatalogue("slash", query)) {
    for (const meta of section.commands) {
      const id = toCommandId(meta.id);
      if (!id) continue;
      items.push({
        title: meta.label,
        description: meta.description ?? "",
        icon: meta.icon,
        group: query.trim() ? undefined : COMMAND_GROUP_LABELS[meta.group],
        shortcut: meta.shortcut ? formatShortcut(meta.shortcut) : undefined,
        command: ({ editor, range }) =>
          runBlockMenuCommand(editor, id, { range }),
      });
    }
  }
  return items;
}

// ── Helper: build a file item ─────────────────────────────────────────────────

function makeFileItem(file: {
  filename: string;
  path: string;
}): CommandProviderItem {
  return {
    title: formatLinkDisplay(file.filename),
    description: file.path,
    icon: "file",
    command: ({ editor, range }) => {
      editor.chain().focus().deleteRange(range).run();
      insertLinkedText(editor, range.from, formatLinkDisplay(file.filename), {
        href: file.path,
      });
    },
  };
}

// ── Helper: inject category section headers ───────────────────────────────────

function injectGroupHeaders(
  items: CommandProviderItem[],
): CommandProviderItem[] {
  const result: CommandProviderItem[] = [];
  let lastGroup = "";
  for (const item of items) {
    if (item.group && item.group !== lastGroup) {
      result.push({
        title: item.group,
        description: "",
        icon: "",
        isGroupHeader: true,
        command: () => {},
      });
      lastGroup = item.group;
    }
    result.push(item);
  }
  return result;
}

// ── Extension ──────────────────────────────────────────────────────────────────

const commandRegistryPluginKey = new PluginKey("commandRegistry");

registerEditorCommand({
  id: "file.link",
  run: (editor, args) => {
    const range = args?.range;
    const insertFrom = range?.from ?? editor.state.selection.from;
    if (range) editor.chain().focus().deleteRange(range).run();
    openWorkspacePicker(editor, insertFrom, "fileLink");
  },
});

registerEditorCommand({
  id: "image.workspaceSearch",
  run: (editor, args) => {
    const range = args?.range;
    const insertFrom = range?.from ?? editor.state.selection.from;
    if (range) editor.chain().focus().deleteRange(range).run();
    openWorkspacePicker(editor, insertFrom, "image");
  },
});

export const CommandRegistry = Extension.create({
  name: "commandRegistry",

  addProseMirrorPlugins() {
    const suggestionConfig: Omit<SuggestionOptions, "editor"> = {
      char: "/",
      pluginKey: commandRegistryPluginKey,

      // Fire anywhere inline text is accepted: paragraphs, list items, table cells, etc.
      allow: ({ state, range }) => {
        const $from = state.doc.resolve(range.from);
        if (!$from.parent.inlineContent) {
          return false;
        }

        // Never inside code: "/" is literal text in a code block or inline code.
        if ($from.parent.type.spec.code) {
          return false;
        }
        const codeMark = state.schema.marks.code;
        if (
          codeMark &&
          (state.doc.rangeHasMark(range.from, range.to, codeMark) ||
            codeMark.isInSet($from.marks()))
        ) {
          return false;
        }

        // Get matched text to verify query syntax
        const text = state.doc.textBetween(range.from, range.to);
        if (!text.startsWith("/")) {
          return false;
        }
        const q = text.slice(1);

        if (q.length > 0) {
          // Check if query contains dot, slash, backslash, or colon
          const hasInvalidChar = /[./\\:]/.test(q);
          if (hasInvalidChar) {
            // Only allow if it is a file/image search command
            const isFileSearch = /^(link|file|image|img)\s/.test(
              q.toLowerCase(),
            );
            if (!isFileSearch) {
              return false;
            }
          }
        }

        // Text immediately after the cursor must not veto the trigger:
        // typing /ad at the start of a paragraph (or after a space
        // mid-paragraph) to comment on that block is the natural entry,
        // and the old charAfter guard silently left the /ad as residue
        // with no menu (Mac hand-test, 2026-12-29). Mid-word slashes
        // (and/or, 1/2, URLs) stay literal via the suggestion prefix
        // rule (start of block or after a space) plus the invalid-char
        // query check above.
        return true;
      },

      // Called when an item is confirmed (Enter or click).
      command: ({ editor, range, props }: any) => {
        (props as CommandProviderItem).command({ editor, range });
      },

      // NOTE: @tiptap/suggestion only passes { query } here — no editor/range.
      items: ({ query }: { query: string }) => {
        const q = query.toLowerCase();

        // File-link mode: activated by typing "/link <text>" or "/file <text>"
        const fileLinkMatch = q.match(/^(link|file)\s(.*)/);
        if (fileLinkMatch) {
          return fileCache
            .search(fileLinkMatch[2].trim(), 15)
            .map(makeFileItem);
        }

        // Image mode: activated by typing "/image <text>" or "/img <text>"
        const imageMatch = q.match(/^(image|img)\s(.*)/);
        if (imageMatch) {
          return fileCache
            .search(imageMatch[2].trim(), 200)
            .filter((file) => isImagePath(file.path))
            .slice(0, 15)
            .map((file) => ({
              title: formatLinkDisplay(file.filename),
              description: file.path,
              icon: "file-media",
              command: ({ editor, range }: { editor: any; range: any }) => {
                editor
                  .chain()
                  .focus()
                  .deleteRange(range)
                  .insertContentAt(range.from, [
                    {
                      type: "image",
                      attrs: {
                        src: file.path,
                        alt: formatLinkDisplay(file.filename),
                      },
                    },
                    { type: "text", text: " " },
                  ])
                  .run();
              },
            }));
        }

        // Default: the registry catalogue, grouped when there is no query.
        return injectGroupHeaders(makeBlockItems(query));
      },

      render: () => {
        let component: SuggestionList | null = null;
        let activeCommandCallback: ((item: any) => void) | null = null;

        return {
          onStart: (props: any) => {
            activeCommandCallback = props.command;
            component = new SuggestionList((item) => {
              if (activeCommandCallback) {
                activeCommandCallback(item);
              }
            });
            component.mount(props);
          },
          onUpdate: (props: any) => {
            activeCommandCallback = props.command;
            component?.update(props);
          },
          onKeyDown: (props: any) => {
            return component?.handleKeyDown(props.event) ?? false;
          },
          onExit: () => {
            component?.destroy();
            component = null;
            activeCommandCallback = null;
          },
        };
      },
    };

    return [Suggestion({ editor: this.editor, ...suggestionConfig })];
  },
});

export default CommandRegistry;

import type { TipTapPlugin } from "../core/tipTapPlugin";

export const plugin: TipTapPlugin = {
  name: "commandRegistry",
  build(_ctx) {
    return CommandRegistry;
  },
};
