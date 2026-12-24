/**
 * Items of the three selection bars (text, table, image) as toolbar groups.
 * Table and image actions come from the shared action lists, so the bar, the
 * context menus and the toolbar's Table menu stay in step.
 */

import type { Editor } from "@tiptap/core";
import { DialogSystem } from "../core/dialogSystem";
import {
  COMMAND_GROUP_LABELS,
  commandIcon,
  commandLabel,
} from "../core/editorCommands";
import type { MenuEntry } from "../core/uiDomOverlays";
import {
  imageAskActions,
  imageEditActions,
  imageRevealActions,
  isExternalImage,
} from "../features/image/contextMenu";
import { reportTableOpFailed } from "../utils/sharedTableOps";
import {
  tableActions,
  tableColumnActions,
  tableRowActions,
  tableSortActions,
  type MenuAction,
} from "../utils/tableMenuActions";
import { getVscodeApi } from "../utils/vscodeApi";
import type { AiAvailability } from "../../shared/aiAvailability";
import { getAiState } from "../core/aiState";
import { selectionAskAiEntries } from "../core/askAiEntries";
import { paragraphEntries } from "./toolbarGroups";
import { commandButton } from "./toolbarCommands";
import type {
  ToolbarAction,
  ToolbarButtonItem,
  ToolbarGroupConfig,
  ToolbarItem,
} from "./toolbarTypes";

const group = (
  id: ToolbarGroupConfig["id"],
  label: string,
  items: ToolbarItem[],
): ToolbarGroupConfig => ({ id, label, items });

/** Text bar: Turn into ▾ | formatting, link, highlight, colour | Ask AI ▾ | Copy as Markdown. */
export function textBarGroups(
  editor: Editor,
  ai: AiAvailability = getAiState(),
): ToolbarGroupConfig[] {
  const askAi = commandLabel("selection.askAi");
  const groups = [
    group("turnInto", COMMAND_GROUP_LABELS.turnInto, [
      {
        type: "menu",
        id: "turnInto",
        label: COMMAND_GROUP_LABELS.turnInto,
        showLabel: true,
        entries: () => paragraphEntries(editor, { lists: true }),
      },
    ]),
    group("format", COMMAND_GROUP_LABELS.format, [
      commandButton(editor, "format.bold"),
      commandButton(editor, "format.italic"),
      commandButton(editor, "format.underline"),
      commandButton(editor, "format.strike"),
      commandButton(editor, "format.code"),
      commandButton(editor, "link.edit"),
      commandButton(editor, "format.highlight", { toggle: true }),
      {
        type: "color",
        id: "colour",
        label: commandLabel("format.colour"),
        icon: commandIcon("format.colour"),
      },
    ]),
  ];
  // Ask AI follows only while a built-in provider is on.
  if (ai.text) {
    groups.push(
      group("askAi", askAi, [
        {
          type: "menu",
          id: "askAi",
          label: askAi,
          icon: commandIcon("selection.askAi"),
          showLabel: true,
          entries: () => selectionAskAiEntries(editor),
        },
      ]),
    );
  }
  groups.push(
    group("clipboard", "Clipboard", [commandButton(editor, "markdown.copy")]),
  );
  return groups;
}

function toToolbarAction(
  editor: Editor,
  action: MenuAction,
  hover?: string,
): ToolbarAction {
  return {
    id: action.id,
    label: hover ?? action.label,
    icon: action.icon,
    danger: action.danger,
    isEnabled: action.isEnabled,
    disabledReason: action.disabledReason,
    run: () => {
      editor.commands.focus();
      if (!action.run()) reportTableOpFailed(action.label);
    },
  };
}

/** Hover text that names what the action touches. */
const TABLE_HOVER: Record<string, string> = {
  "row.delete": "Delete current row",
  "column.delete": "Delete current column",
  "row.insertAbove": "Insert row above current row",
  "row.insertBelow": "Insert row below current row",
  "column.insertLeft": "Insert column left of current column",
  "column.insertRight": "Insert column right of current column",
};

export function tableBarGroups(editor: Editor): ToolbarGroupConfig[] {
  const toActions = (list: MenuAction[]) =>
    list.map((a) => toToolbarAction(editor, a, TABLE_HOVER[a.id]));
  // Sort lives here only. Convert to panel or to table: whichever applies.
  const tableMenu = () => {
    const whole = tableActions(editor);
    const only = (id: string) => whole.filter((a) => a.id === id);
    const convert = whole.filter(
      (a) =>
        (a.id === "table.toPanels" || a.id === "table.toTable") &&
        a.isEnabled?.() !== false,
    );
    return [
      ...tableSortActions(editor),
      ...only("table.exportCsv"),
      ...convert,
      ...only("table.delete"),
    ];
  };

  return [
    group("table", COMMAND_GROUP_LABELS.table, [
      {
        type: "actions",
        id: "row",
        label: "Row",
        icon: "table-row-insert",
        showLabel: true,
        actions: () => toActions(tableRowActions(editor)),
      },
      {
        type: "actions",
        id: "column",
        label: "Column",
        icon: "table-column-insert",
        showLabel: true,
        actions: () => toActions(tableColumnActions(editor)),
      },
      {
        type: "actions",
        id: "table",
        label: COMMAND_GROUP_LABELS.table,
        icon: "table",
        showLabel: true,
        actions: () => toActions(tableMenu()),
      },
    ]),
  ];
}

// ── Image ───────────────────────────────────────────────────────────────────

export function selectedImage(editor: Editor): HTMLImageElement | null {
  const dom = editor.view.nodeDOM(editor.state.selection.from);
  if (dom instanceof HTMLImageElement) return dom;
  return dom instanceof HTMLElement ? dom.querySelector("img") : null;
}

function imagePath(img: HTMLImageElement): string {
  return img.getAttribute("data-markdown-src") || img.getAttribute("src") || "";
}

function setImageWidth(editor: Editor, width: number | null): void {
  if (width === null) {
    editor.commands.updateAttributes("image", { width: null, height: null });
    return;
  }
  const img = selectedImage(editor);
  const ratio =
    img && img.naturalWidth > 0 ? img.naturalHeight / img.naturalWidth : null;
  editor.commands.updateAttributes("image", {
    width,
    height: ratio === null ? null : Math.round(width * ratio),
  });
}

function fitWidth(editor: Editor): number {
  return Math.round(editor.view.dom.clientWidth);
}

function askCustomWidth(editor: Editor): void {
  const current = Number(editor.getAttributes("image").width) || 0;
  const handle = DialogSystem.openForm({
    title: "Custom image size",
    size: "sm",
    primary: "Apply",
    fields: [
      {
        name: "width",
        label: "Width (px)",
        type: "number",
        integer: true,
        min: 16,
        max: 4000,
        value: current ? String(current) : "",
        required: true,
      },
    ],
  });
  void handle.result.then((values) => {
    if (values) setImageWidth(editor, Number(values.width));
  });
}

function imageSizeEntries(editor: Editor): MenuEntry[] {
  const width = Number(editor.getAttributes("image").width) || 0;
  const fit = fitWidth(editor);
  const isFit = width > 0 && width === fit;
  return [
    {
      type: "radio",
      id: "image.size.original",
      group: "image-size",
      label: "Original",
      checked: width === 0,
      onSelect: () => setImageWidth(editor, null),
    },
    {
      type: "radio",
      id: "image.size.fit",
      group: "image-size",
      label: "Fit width",
      checked: isFit,
      onSelect: () => setImageWidth(editor, fitWidth(editor)),
    },
    {
      type: "radio",
      id: "image.size.custom",
      group: "image-size",
      label: "Custom…",
      checked: width > 0 && !isFit,
      onSelect: () => askCustomWidth(editor),
    },
  ];
}

function actionButton(action: MenuAction): ToolbarButtonItem {
  return {
    type: "button",
    id: action.id,
    label: action.label,
    icon: action.icon,
    showLabel: true,
    danger: action.danger,
    run: () => void action.run(),
  };
}

export function imageBarGroups(
  editor: Editor,
  img: HTMLImageElement | null,
  ai: AiAvailability = getAiState(),
): ToolbarGroupConfig[] {
  const vscode = getVscodeApi();
  const local = img !== null && !isExternalImage(imagePath(img));
  const edit = img && local ? imageEditActions(editor, img, vscode) : [];
  const reveal = img && local ? imageRevealActions(img, vscode) : [];
  const pick = (list: MenuAction[], id: string) =>
    list.filter((a) => a.id === id).map(actionButton);

  const askAi = commandLabel("selection.askAi");
  const deleteLabel = commandLabel("block.delete");

  const groups = [
    group("image", COMMAND_GROUP_LABELS.image, [
      {
        type: "menu",
        id: "imageSize",
        label: "Size",
        icon: "screen-full",
        showLabel: true,
        entries: () => imageSizeEntries(editor),
      },
      ...pick(edit, "image.rename"),
      ...pick(edit, "image.replace"),
      ...pick(reveal, "image.revealInOs"),
    ]),
  ];
  // Image prompts need the vision provider (ADR 0016).
  if (ai.vision) {
    groups.push(
      group("askAi", askAi, [
        {
          type: "menu",
          id: "askAi",
          label: askAi,
          icon: commandIcon("selection.askAi"),
          showLabel: true,
          entries: () =>
            img
              ? imageAskActions(img, vscode).map((a): MenuEntry => ({
                  type: "item",
                  id: a.id,
                  label: a.label,
                  icon: a.icon,
                  onSelect: () => void a.run(),
                }))
              : [],
        },
      ]),
    );
  }
  groups.push(
    group("imageActions", COMMAND_GROUP_LABELS.block, [
      {
        type: "button",
        id: "image.delete",
        label: deleteLabel,
        icon: commandIcon("block.delete"),
        showLabel: true,
        danger: true,
        run: () => editor.chain().focus().deleteSelection().run(),
      },
    ]),
  );
  return groups;
}
