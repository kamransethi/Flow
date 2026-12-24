/**
 * The block menu (ADR 0013): one searchable catalogue of everything the editor
 * can insert, opened from the "+" handle and Insert, and the block handle's
 * option menu. Both render from `listEditorCommands`, so a label, icon or
 * shortcut is written once. The slash menu lists the same catalogue through
 * `runBlockMenuCommand`.
 */

import type { Editor } from "@tiptap/core";
import "./builtinCommands";
import { resolveCurrentBlock } from "./blockCommands";
import { isTextBlock } from "./blockHandleActions";
import {
  blockHandleCommands,
  buildCatalogue,
  flattenCatalogue,
  toCommandId,
} from "./blockMenuModel";
import {
  formatShortcut,
  getEditorCommand,
  runEditorCommand,
  startCommandChain,
  type EditorCommandArgs,
  type EditorCommandId,
  type EditorCommandMeta,
} from "./editorCommands";
import { moveActive } from "./uiComboboxModel";
import {
  createBlockMenuEmpty,
  createBlockMenuGroupLabel,
  createBlockMenuRow,
  createBlockMenuSearch,
} from "./uiDomBlockMenu";
import { createIcon } from "./uiDomButtons";
import {
  createPopover,
  openMenu,
  type FloatAnchor,
  type MenuEntry,
  type MenuItemEntry,
  type OpenMenuHandle,
} from "./uiDomOverlays";

export interface OpenBlockMenuOptions {
  editor: Editor;
  /** Element to open beside, or a rectangle (the caret) to open under. */
  anchor: HTMLElement | DOMRect;
  /**
   * `blockMenu`: the insert catalogue. `blockHandle`: Turn into, Duplicate,
   * Copy link to block, Ask AI and Delete for the top-level block that holds
   * the selection.
   */
  surface: "blockMenu" | "blockHandle";
  /** Slash trigger text to replace; passed to the chosen command. */
  range?: { from: number; to: number };
  /**
   * Runs once the menu has closed, just before the chosen command, so a caller
   * can move the cursor to the insertion point only when something is chosen.
   */
  beforeRun?: () => void;
  onClose?: () => void;
}

export interface BlockMenuHandle {
  close(): void;
}

/**
 * Commands that open their own dialog or picker on the current selection and
 * ignore `args.range`; the slash text is removed first so it does not remain.
 */
const IGNORES_RANGE: ReadonlySet<EditorCommandId> = new Set([
  "link.edit",
  "emoji.insert",
  "panels.openDialog",
]);

/** Runs a catalogue command, removing the slash text the command may ignore. */
export function runBlockMenuCommand(
  editor: Editor,
  id: EditorCommandId,
  args: EditorCommandArgs = {},
): void {
  if (args.range && IGNORES_RANGE.has(id)) {
    startCommandChain(editor, args).run();
    runEditorCommand(id, editor);
    return;
  }
  runEditorCommand(id, editor, args);
}

function floatAnchor(anchor: HTMLElement | DOMRect): FloatAnchor {
  return anchor instanceof Element
    ? anchor
    : { x: anchor.left, y: anchor.bottom };
}

function shortcutOf(meta: EditorCommandMeta): string | undefined {
  return meta.shortcut ? formatShortcut(meta.shortcut) : undefined;
}

let menuSeq = 0;
let active: { anchor: HTMLElement | DOMRect; handle: BlockMenuHandle } | null =
  null;

/** True while a block menu is showing. */
export function isBlockMenuOpen(): boolean {
  return active !== null;
}

/**
 * Opens the block menu. Opening it again from the same anchor closes it (the
 * returned handle is then inert and `onClose` fires at once), so a "+" button
 * or Insert toggles the menu.
 */
export function openBlockMenu(opts: OpenBlockMenuOptions): BlockMenuHandle {
  if (active) {
    const previous = active;
    active = null;
    previous.handle.close();
    if (previous.anchor === opts.anchor) {
      opts.onClose?.();
      return { close: () => {} };
    }
  }

  const entry: { anchor: HTMLElement | DOMRect; handle: BlockMenuHandle } = {
    anchor: opts.anchor,
    handle: { close: () => {} },
  };
  const done = () => {
    if (active === entry) active = null;
  };
  active = entry;
  entry.handle =
    opts.surface === "blockHandle"
      ? openHandleMenu(opts, done)
      : openCatalogueMenu(opts, done);
  return entry.handle;
}

function openCatalogueMenu(
  opts: OpenBlockMenuOptions,
  done: () => void,
): BlockMenuHandle {
  const { editor } = opts;
  const seq = (menuSeq += 1);
  const search = createBlockMenuSearch({
    label: "Search blocks",
    placeholder: "Search blocks",
  });
  const { input } = search;
  const list = document.createElement("div");
  list.className = "ui-block-menu-list";
  list.id = `ui-block-menu-list-${seq}`;
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", "Blocks");
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-expanded", "true");
  input.setAttribute("aria-controls", list.id);
  input.setAttribute("aria-autocomplete", "list");

  let query = "";
  let commands: EditorCommandMeta[] = [];
  let rows: HTMLElement[] = [];
  let activeIndex = -1;
  let closed = false;

  const anchorEl = opts.anchor instanceof Element ? opts.anchor : null;
  const popover = createPopover({
    anchor: floatAnchor(opts.anchor),
    label: "Insert block",
    role: "dialog",
    className: "ui-block-menu",
    placement: "bottom-start",
    themeOrigin: opts.editor.view.dom,
    // Outside presses are handled below so the anchor can toggle the menu.
    outsideClick: false,
    onClose: () => close(),
  });
  popover.el.append(search.el, list);

  const onOutside = (e: MouseEvent) => {
    const target = e.target as Node | null;
    if (target && (popover.el.contains(target) || anchorEl?.contains(target))) {
      return;
    }
    close();
  };

  function close(): void {
    if (closed) return;
    closed = true;
    document.removeEventListener("mousedown", onOutside, true);
    popover.destroy();
    done();
    editor.view.focus();
    opts.onClose?.();
  }

  function setActive(index: number, scroll = true): void {
    activeIndex = index;
    rows.forEach((row, i) => {
      const selected = i === index;
      row.setAttribute("aria-selected", selected ? "true" : "false");
      row.classList.toggle("is-selected", selected);
      if (selected && scroll) row.scrollIntoView?.({ block: "nearest" });
    });
    if (index >= 0 && rows[index]) {
      input.setAttribute("aria-activedescendant", rows[index].id);
    } else {
      input.removeAttribute("aria-activedescendant");
    }
  }

  function choose(index: number): void {
    const meta = commands[index];
    const id = meta ? toCommandId(meta.id) : null;
    if (!id) return;
    close();
    opts.beforeRun?.();
    editor.view.focus();
    runBlockMenuCommand(editor, id, { range: opts.range });
  }

  function render(): void {
    const sections = buildCatalogue("blockMenu", query);
    commands = flattenCatalogue(sections);
    rows = [];
    list.replaceChildren();

    if (commands.length === 0) {
      list.append(createBlockMenuEmpty(query));
      setActive(-1);
      return;
    }

    let index = 0;
    for (const section of sections) {
      if (section.heading) {
        list.append(createBlockMenuGroupLabel(section.heading));
      }
      for (const meta of section.commands) {
        const i = index;
        index += 1;
        const row = createBlockMenuRow({
          id: meta.id,
          label: meta.label,
          icon: meta.icon,
          description: meta.description,
          shortcut: shortcutOf(meta),
          query,
        });
        row.id = `${list.id}-${i}`;
        // Keep focus in the search box so a click does not blur it.
        row.addEventListener("mousedown", (e) => e.preventDefault());
        row.addEventListener("mousemove", () => {
          if (activeIndex !== i) setActive(i, false);
        });
        row.addEventListener("click", () => choose(i));
        rows.push(row);
        list.append(row);
      }
    }
    setActive(0);
  }

  input.addEventListener("input", () => {
    query = input.value;
    render();
  });
  input.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    switch (e.key) {
      case "ArrowDown":
      case "ArrowUp":
      case "Home":
      case "End": {
        e.preventDefault();
        const next = moveActive(
          activeIndex,
          e.key,
          commands.map(() => ({ disabled: false })),
        );
        if (next >= 0) setActive(next);
        break;
      }
      case "Enter":
        e.preventDefault();
        if (activeIndex >= 0) choose(activeIndex);
        break;
      case "Tab":
        e.preventDefault();
        close();
        break;
    }
  });

  render();
  popover.open();
  document.addEventListener("mousedown", onOutside, true);
  input.focus({ preventScroll: true });
  return { close };
}

const DISABLED_REASONS: Readonly<Record<string, string>> = {};
const DEFAULT_DISABLED_REASON = "Not available for this block";
/** Actions that only some blocks have; hidden, not disabled, elsewhere. */
const HIDDEN_WHEN_DISABLED: ReadonlySet<string> = new Set(["block.properties"]);

type HandleLevel = "root" | "turnInto";

function openHandleMenu(
  opts: OpenBlockMenuOptions,
  done: () => void,
): BlockMenuHandle {
  const { editor } = opts;
  const anchor = floatAnchor(opts.anchor);
  const block = resolveCurrentBlock(editor);
  if (!block) {
    done();
    return { close: () => {} };
  }

  const model = blockHandleCommands(isTextBlock(block.node));
  let pending: EditorCommandId | null = null;
  let current: OpenMenuHandle | null = null;
  let switching = false;
  let closed = false;

  const isEnabled = (id: EditorCommandId): boolean => {
    const command = getEditorCommand(id);
    // A block-specific action whose owner is not loaded is not offered.
    if (!command) return !HIDDEN_WHEN_DISABLED.has(id);
    return command.isEnabled ? command.isEnabled(editor) : true;
  };

  const itemFor = (
    meta: EditorCommandMeta,
    hideWhenDisabled: boolean,
  ): MenuItemEntry | null => {
    const id = toCommandId(meta.id);
    if (!id) return null;
    const enabled = isEnabled(id);
    if (!enabled && hideWhenDisabled) return null;
    return {
      type: "item",
      id: meta.id,
      label: meta.label,
      icon: meta.icon,
      shortcut: shortcutOf(meta),
      danger: meta.danger,
      disabled: !enabled,
      disabledReason: enabled
        ? undefined
        : (DISABLED_REASONS[meta.id] ?? DEFAULT_DISABLED_REASON),
      onSelect: () => {
        pending = id;
      },
    };
  };

  const turnIntoItems = model.turnInto
    .map((meta) => itemFor(meta, true))
    .filter((item): item is MenuItemEntry => item !== null);

  const entriesFor = (level: HandleLevel): MenuEntry[] => {
    if (level === "turnInto") {
      return [
        {
          type: "item",
          id: "block.back",
          label: "Back",
          icon: "arrow-left",
          keepOpen: true,
          onSelect: () => show("root"),
        },
        { type: "label", label: "Turn into" },
        ...turnIntoItems,
      ];
    }

    const actions = [...model.actions, ...model.danger]
      .map((meta) => itemFor(meta, HIDDEN_WHEN_DISABLED.has(meta.id)))
      .filter((item): item is MenuItemEntry => item !== null);
    const entries: MenuEntry[] = [];
    if (turnIntoItems.length > 0) {
      entries.push(
        {
          type: "item",
          id: "block.turnInto",
          label: "Turn into",
          icon: "arrow-swap",
          keepOpen: true,
          onSelect: () => show("turnInto"),
        },
        { type: "separator" },
      );
    }
    return [...entries, ...actions];
  };

  const finish = (): void => {
    if (closed) return;
    closed = true;
    done();
    opts.onClose?.();
    editor.view.focus();
    if (pending) {
      const id = pending;
      pending = null;
      opts.beforeRun?.();
      runEditorCommand(id, editor);
    }
  };

  function show(level: HandleLevel): void {
    if (closed) return;
    const previous = current;
    current = null;
    switching = true;
    previous?.close();
    switching = false;

    const menu = openMenu(anchor, entriesFor(level), {
      label: level === "root" ? "Block options" : "Turn into",
      placement: "bottom-start",
      themeOrigin: editor.view.dom,
      // Back stays first and "Turn into" keeps registry order.
      keepOrder: level === "turnInto",
      onClose: () => {
        if (!switching) finish();
      },
    });
    current = menu;

    const turnInto = menu.el.querySelector<HTMLElement>(
      '[data-id="block.turnInto"]',
    );
    if (turnInto) {
      const chevron = createIcon("chevron-right", 16);
      chevron.classList.add("ui-menu-chevron");
      turnInto.append(chevron);
    }
    if (level === "root" && previous) turnInto?.focus();

    menu.el.addEventListener("keydown", (e) => {
      const focused = menu.el.ownerDocument.activeElement;
      if (
        e.key === "ArrowRight" &&
        focused instanceof HTMLElement &&
        focused.dataset.id === "block.turnInto"
      ) {
        e.preventDefault();
        focused.click();
      } else if (e.key === "ArrowLeft" && level === "turnInto") {
        e.preventDefault();
        show("root");
      }
    });
  }

  show("root");
  return { close: () => current?.close() };
}
