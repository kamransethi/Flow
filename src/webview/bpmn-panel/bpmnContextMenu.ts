/**
 * Pure BPMN context-menu model: classifies the right-clicked target, decides
 * which actions apply to each shape type, and maps the entries to bpmn-js
 * services through bpmnEditorControls. No DOM or React here, so every shape
 * type and menu surface can be unit-tested with a fake modeler.
 */
import { formatShortcut } from "../core/editorCommands";
import type { ContextMenuEntry, SubmenuEntry } from "../core/uiDomContextMenu";
import type { MenuItemEntry } from "../core/uiDomOverlays";
import type { BpmnModelerLike } from "./bpmnDocumentSync";
import {
  actionAddLane,
  actionAlign,
  actionAppend,
  actionClipboard,
  actionCollapse,
  actionColor,
  actionDelete,
  actionDirectEdit,
  actionDistribute,
  actionFit,
  actionLink,
  actionMoveToOrigin,
  actionOpenReplacePopup,
  actionSelectAll,
  actionSpaceEvenly,
  actionSplitLane,
  actionToggleGrid,
  actionZoomReset,
  canChangeType,
  canPasteFromClipboard,
  deletableElements,
  readToolbarState,
  type BpmnAppendSpec,
  type BpmnColorPreset,
} from "./bpmnEditorControls";
import {
  getElementLink,
  postElementLink,
  type BpmnElementLike,
} from "./bpmnLinks";
import {
  getChildLaneElements,
  hasBpmnEventDefinition,
  isBpmnType,
  isEventSubProcessElement,
  isExpandedBpmnElement,
  isHorizontalBpmnElement,
  isLabelElement,
  isResizableShape,
} from "./bpmnResize";

export interface BpmnContextMenuModel {
  label: string;
  entries: ContextMenuEntry[];
}

export interface BpmnContextMenuInput {
  modeler: BpmnModelerLike;
  /** Resolved owner element, or null for the empty canvas. */
  target: BpmnElementLike | null;
  /** Current selection after right-click selection handling. */
  selection: BpmnElementLike[];
  presets: BpmnColorPreset[];
  point: { x: number; y: number };
  post: (message: unknown) => void;
  openPopover: (kind: "size" | "link") => void;
}

export interface BpmnAppendTarget extends BpmnAppendSpec {
  id: string;
  label: string;
}

export interface BpmnLaneAction {
  id:
    "add-lane-above" | "add-lane-below" | "split-lane-two" | "split-lane-three";
  label: string;
}

const NATIVE_CONTEXT_SELECTOR = [
  "input",
  "textarea",
  "select",
  "[contenteditable='true']",
  ".djs-direct-editing-parent",
  ".djs-direct-editing-content",
  ".djs-popup",
  ".djs-search-container",
  ".djs-palette",
  ".djs-context-pad",
  ".djs-minimap",
  ".bpmn-link-badge",
].join(", ");

/** Inputs, label editing, search pad, popup, palette and badges keep the browser menu. */
export function keepsNativeContextMenu(target: EventTarget | null): boolean {
  const el = target as Element | null;
  if (!el || typeof el.closest !== "function") return false;
  return !!el.closest(NATIVE_CONTEXT_SELECTOR);
}

const COPY_FIRST_REASON = "Copy or cut elements first";
const SHORTCUT_CUT = () => formatShortcut({ mod: true, key: "X" });
const SHORTCUT_COPY = () => formatShortcut({ mod: true, key: "C" });
const SHORTCUT_PASTE = () => formatShortcut({ mod: true, key: "V" });
const SHORTCUT_DUPLICATE = () => formatShortcut({ mod: true, key: "D" });
const SHORTCUT_RENAME = () => formatShortcut({ key: "E" });
const SHORTCUT_CHANGE_TYPE = () => formatShortcut({ key: "R" });
const SHORTCUT_DELETE = () => formatShortcut({ key: "Del" });
const SHORTCUT_SELECT_ALL = () => formatShortcut({ mod: true, key: "A" });

const ALIGN_ACTIONS = [
  { type: "left", label: "Align left", icon: "align-left" },
  { type: "center", label: "Align center", icon: "align-center" },
  { type: "right", label: "Align right", icon: "align-right" },
  { type: "top", label: "Align top", icon: "align-top" },
  { type: "middle", label: "Align middle", icon: "align-middle" },
  { type: "bottom", label: "Align bottom", icon: "align-bottom" },
] as const;

function item(
  id: string,
  label: string,
  icon: string,
  opts: Partial<Omit<MenuItemEntry, "type" | "id" | "label" | "icon">> = {},
): MenuItemEntry {
  return { type: "item", id, label, icon, ...opts };
}

function submenu(
  id: string,
  label: string,
  icon: string,
  items: ContextMenuEntry[],
): SubmenuEntry {
  return { type: "submenu", id, label, icon, items };
}

function groups(...sections: ContextMenuEntry[][]): ContextMenuEntry[] {
  const out: ContextMenuEntry[] = [];
  for (const section of sections) {
    if (section.length === 0) continue;
    if (out.length > 0) out.push({ type: "separator" });
    out.push(...section);
  }
  return out;
}

/** Accessible menu name for an element type. */
export function bpmnMenuLabel(element: BpmnElementLike): string {
  if (isBpmnType(element, "bpmn:Event")) return "Event";
  if (isBpmnType(element, "bpmn:CallActivity")) return "Call activity";
  if (isBpmnType(element, "bpmn:Task")) return "Task";
  if (isBpmnType(element, "bpmn:SubProcess")) return "Sub-process";
  if (isBpmnType(element, "bpmn:Gateway")) return "Gateway";
  if (isBpmnType(element, "bpmn:Participant")) return "Pool";
  if (isBpmnType(element, "bpmn:Lane")) return "Lane";
  if (
    isBpmnType(element, "bpmn:DataObjectReference") ||
    isBpmnType(element, "bpmn:DataStoreReference")
  ) {
    return "Data reference";
  }
  if (isBpmnType(element, "bpmn:TextAnnotation")) return "Annotation";
  if (isBpmnType(element, "bpmn:Group")) return "Group";
  if (isBpmnType(element, "bpmn:SequenceFlow")) return "Sequence flow";
  if (
    isBpmnType(element, "bpmn:MessageFlow") ||
    isBpmnType(element, "bpmn:Association") ||
    isBpmnType(element, "bpmn:DataInputAssociation") ||
    isBpmnType(element, "bpmn:DataOutputAssociation")
  ) {
    return "Connection";
  }
  return "Element";
}

const LABEL_TYPES = [
  "bpmn:FlowElement",
  "bpmn:Participant",
  "bpmn:Lane",
  "bpmn:SequenceFlow",
  "bpmn:MessageFlow",
  "bpmn:DataInput",
  "bpmn:DataOutput",
  "bpmn:TextAnnotation",
  "bpmn:Group",
] as const;

export function supportsLabelEditing(element: BpmnElementLike): boolean {
  if (!element.businessObject) return false;
  return LABEL_TYPES.some((type) => isBpmnType(element, type));
}

const ANNOTATION_TYPES = [
  "bpmn:FlowNode",
  "bpmn:InteractionNode",
  "bpmn:DataObjectReference",
  "bpmn:DataStoreReference",
  "bpmn:Group",
  "bpmn:SequenceFlow",
  "bpmn:MessageFlow",
] as const;

export function canAddTextAnnotationFor(element: BpmnElementLike): boolean {
  return ANNOTATION_TYPES.some((type) => isBpmnType(element, type));
}

/** Mirror ContextPadProvider's append set and labels per element type. */
export function appendTargetsFor(element: BpmnElementLike): BpmnAppendTarget[] {
  if (isBpmnType(element, "bpmn:EventBasedGateway")) {
    return [
      {
        id: "append.receive-task",
        label: "Append receive task",
        type: "bpmn:ReceiveTask",
      },
      {
        id: "append.message-intermediate-event",
        label: "Append message intermediate catch event",
        type: "bpmn:IntermediateCatchEvent",
        eventDefinitionType: "bpmn:MessageEventDefinition",
      },
      {
        id: "append.timer-intermediate-event",
        label: "Append timer intermediate catch event",
        type: "bpmn:IntermediateCatchEvent",
        eventDefinitionType: "bpmn:TimerEventDefinition",
      },
      {
        id: "append.condition-intermediate-event",
        label: "Append conditional intermediate catch event",
        type: "bpmn:IntermediateCatchEvent",
        eventDefinitionType: "bpmn:ConditionalEventDefinition",
      },
      {
        id: "append.signal-intermediate-event",
        label: "Append signal intermediate catch event",
        type: "bpmn:IntermediateCatchEvent",
        eventDefinitionType: "bpmn:SignalEventDefinition",
      },
    ];
  }
  if (
    isBpmnType(element, "bpmn:BoundaryEvent") &&
    hasBpmnEventDefinition(element, "bpmn:CompensateEventDefinition")
  ) {
    return [
      {
        id: "append.compensation-activity",
        label: "Append compensation activity",
        type: "bpmn:Task",
        options: { isForCompensation: true },
      },
    ];
  }
  if (
    isBpmnType(element, "bpmn:FlowNode") &&
    !isBpmnType(element, "bpmn:EndEvent") &&
    !element.businessObject?.isForCompensation &&
    !(
      isBpmnType(element, "bpmn:IntermediateThrowEvent") &&
      hasBpmnEventDefinition(element, "bpmn:LinkEventDefinition")
    ) &&
    !isEventSubProcessElement(element)
  ) {
    return [
      { id: "append.append-task", label: "Append task", type: "bpmn:Task" },
      {
        id: "append.gateway",
        label: "Append gateway",
        type: "bpmn:ExclusiveGateway",
      },
      {
        id: "append.end-event",
        label: "Append end event",
        type: "bpmn:EndEvent",
      },
      {
        id: "append.intermediate-event",
        label: "Append intermediate/boundary event",
        type: "bpmn:IntermediateThrowEvent",
      },
    ];
  }
  return [];
}

/** Mirror ContextPadProvider's lane actions on expanded pools and lanes. */
export function laneActionsFor(element: BpmnElementLike): BpmnLaneAction[] {
  if (
    !isBpmnType(element, "bpmn:Lane") &&
    !isBpmnType(element, "bpmn:Participant")
  ) {
    return [];
  }
  if (!isExpandedBpmnElement(element)) return [];
  const actions: BpmnLaneAction[] = [
    { id: "add-lane-above", label: "Add lane above" },
    { id: "add-lane-below", label: "Add lane below" },
  ];
  if (getChildLaneElements(element).length < 2) {
    const horizontal = isHorizontalBpmnElement(element);
    const size = horizontal ? (element.height ?? 0) : (element.width ?? 0);
    if (size >= 120) {
      actions.push({ id: "split-lane-two", label: "Divide into two lanes" });
    }
    if (size >= 180) {
      actions.push({
        id: "split-lane-three",
        label: "Divide into three lanes",
      });
    }
  }
  return actions;
}

export function collapseActionFor(
  element: BpmnElementLike,
): { label: string; expanded: boolean } | null {
  if (isBpmnType(element, "bpmn:SubProcess")) {
    const expanded = isExpandedBpmnElement(element);
    return {
      label: expanded ? "Collapse sub-process" : "Expand sub-process",
      expanded,
    };
  }
  if (isBpmnType(element, "bpmn:Participant")) {
    const expanded = isExpandedBpmnElement(element);
    return {
      label: expanded ? "Collapse pool" : "Expand pool",
      expanded,
    };
  }
  return null;
}

export function canLinkElement(element: BpmnElementLike): boolean {
  return !isLabelElement(element) && !!element.businessObject;
}

function clipboardEntries(modeler: BpmnModelerLike): ContextMenuEntry[] {
  const canPaste = canPasteFromClipboard(modeler);
  return [
    item("bpmn-clipboard.cut", "Cut", "screen-cut", {
      shortcut: SHORTCUT_CUT(),
      onSelect: () => actionClipboard(modeler, "cut"),
    }),
    item("bpmn-clipboard.copy", "Copy", "copy", {
      shortcut: SHORTCUT_COPY(),
      onSelect: () => actionClipboard(modeler, "copy"),
    }),
    item("bpmn-clipboard.paste", "Paste", "clippy", {
      shortcut: SHORTCUT_PASTE(),
      disabled: !canPaste,
      disabledReason: canPaste ? undefined : COPY_FIRST_REASON,
      onSelect: () => actionClipboard(modeler, "paste"),
    }),
    item("bpmn-clipboard.duplicate", "Duplicate", "duplicate", {
      shortcut: SHORTCUT_DUPLICATE(),
      onSelect: () => actionClipboard(modeler, "duplicate"),
    }),
  ];
}

function colorSubmenu(
  modeler: BpmnModelerLike,
  presets: BpmnColorPreset[],
  currentColorId: string | null,
): SubmenuEntry {
  const items = presets.map((preset): MenuItemEntry => ({
    type: "radio",
    id: `bpmn-color.${preset.id}`,
    label: preset.name,
    group: "bpmn-color",
    checked: currentColorId === preset.id,
    swatch: {
      fill: preset.fill || "transparent",
      stroke: preset.stroke || "var(--color-border-strong)",
    },
    onSelect: () => actionColor(modeler, preset),
  }));
  return submenu("bpmn-color", "Color", "paintcan", items);
}

function linkSubmenu(
  modeler: BpmnModelerLike,
  element: BpmnElementLike,
  post: (message: unknown) => void,
  openLink: () => void,
): SubmenuEntry {
  const href = getElementLink(element);
  const items: ContextMenuEntry[] = [
    item("bpmn-link.edit", "Edit link…", "edit", { onSelect: openLink }),
  ];
  if (href) {
    items.push(
      item("bpmn-link.open", "Open link", "link-external", {
        onSelect: () => postElementLink(post, href),
      }),
      item("bpmn-link.remove", "Remove link", "link-break", {
        danger: true,
        onSelect: () => actionLink(modeler, element, ""),
      }),
    );
  }
  return submenu("bpmn-link", "Link", "link", items);
}

function deleteEntry(
  modeler: BpmnModelerLike,
  elements: BpmnElementLike[],
): MenuItemEntry {
  const canDelete = deletableElements(modeler, elements).length > 0;
  return item(
    elements.length > 1 ? "bpmn-delete-selection" : "bpmn-delete",
    elements.length > 1 ? "Delete selection" : "Delete",
    "trash",
    {
      shortcut: SHORTCUT_DELETE(),
      danger: true,
      disabled: !canDelete,
      disabledReason: canDelete
        ? undefined
        : elements.length > 1
          ? "These elements cannot be deleted"
          : "This element cannot be deleted",
      onSelect: () => actionDelete(modeler, elements),
    },
  );
}

function buildSelectionMenu(
  input: BpmnContextMenuInput,
  elements: BpmnElementLike[],
): BpmnContextMenuModel {
  const { modeler, presets } = input;
  const toolbar = readToolbarState(modeler, presets);
  const alignItems = ALIGN_ACTIONS.map((action) =>
    item(`bpmn-align.${action.type}`, action.label, action.icon, {
      onSelect: () => actionAlign(modeler, action.type),
    }),
  );
  const alignSubmenu: SubmenuEntry = {
    type: "submenu",
    id: "bpmn-align",
    label: "Align",
    icon: "align-left",
    disabled: !toolbar.canAlign,
    disabledReason: toolbar.canAlign
      ? undefined
      : "Select at least two alignable shapes to align",
    items: alignItems,
  };
  const distributeReason =
    "Select at least three eligible elements to distribute";
  const spacingReason = "Select at least three eligible shapes to space evenly";
  return {
    label: "Selection actions",
    entries: groups(
      clipboardEntries(modeler),
      [
        colorSubmenu(modeler, presets, toolbar.currentColorId),
        alignSubmenu,
        item(
          "bpmn-distribute.horizontal",
          "Distribute horizontally",
          "distribute-horizontal",
          {
            disabled: !toolbar.canDistribute,
            disabledReason: toolbar.canDistribute
              ? undefined
              : distributeReason,
            onSelect: () => actionDistribute(modeler, "horizontal"),
          },
        ),
        item(
          "bpmn-distribute.vertical",
          "Distribute vertically",
          "distribute-vertical",
          {
            disabled: !toolbar.canDistribute,
            disabledReason: toolbar.canDistribute
              ? undefined
              : distributeReason,
            onSelect: () => actionDistribute(modeler, "vertical"),
          },
        ),
        item(
          "bpmn-space-evenly.horizontal",
          "Space evenly horizontally",
          "space-evenly-horizontal",
          {
            disabled: !toolbar.canSpaceEvenly,
            disabledReason: toolbar.canSpaceEvenly ? undefined : spacingReason,
            onSelect: () =>
              actionSpaceEvenly(modeler, "horizontal", toolbar.gridActive),
          },
        ),
        item(
          "bpmn-space-evenly.vertical",
          "Space evenly vertically",
          "space-evenly-vertical",
          {
            disabled: !toolbar.canSpaceEvenly,
            disabledReason: toolbar.canSpaceEvenly ? undefined : spacingReason,
            onSelect: () =>
              actionSpaceEvenly(modeler, "vertical", toolbar.gridActive),
          },
        ),
      ],
      [deleteEntry(modeler, elements)],
    ),
  };
}

function buildCanvasMenu(input: BpmnContextMenuInput): BpmnContextMenuModel {
  const { modeler, presets } = input;
  const toolbar = readToolbarState(modeler, presets);
  const canPaste = canPasteFromClipboard(modeler);
  return {
    label: "Canvas actions",
    entries: groups(
      [
        item("bpmn-clipboard.paste", "Paste", "clippy", {
          shortcut: SHORTCUT_PASTE(),
          disabled: !canPaste,
          disabledReason: canPaste ? undefined : COPY_FIRST_REASON,
          onSelect: () => actionClipboard(modeler, "paste"),
        }),
        item("bpmn-select-all", "Select all", "select-all", {
          shortcut: SHORTCUT_SELECT_ALL(),
          onSelect: () => actionSelectAll(modeler),
        }),
      ],
      [
        item("bpmn-move-origin", "Move to origin", "move-origin", {
          disabled: !toolbar.canMoveToOrigin,
          disabledReason: toolbar.canMoveToOrigin
            ? undefined
            : "The diagram has no movable elements",
          onSelect: () => actionMoveToOrigin(modeler),
        }),
        {
          type: "checkbox",
          id: "bpmn-grid-snapping",
          label: "Grid snapping",
          checked: toolbar.gridActive,
          onSelect: () => actionToggleGrid(modeler),
        },
      ],
      [
        item("bpmn-fit", "Fit diagram", "fit", {
          onSelect: () => actionFit(modeler),
        }),
        item("bpmn-zoom-reset", "Reset zoom to 100%", "zoom", {
          onSelect: () => actionZoomReset(modeler),
        }),
      ],
    ),
  };
}

function buildElementMenu(
  input: BpmnContextMenuInput,
  element: BpmnElementLike,
): BpmnContextMenuModel {
  const { modeler, presets, point, post, openPopover } = input;
  const toolbar = readToolbarState(modeler, presets);
  const edit: ContextMenuEntry[] = [];
  if (supportsLabelEditing(element)) {
    edit.push(
      item(
        "bpmn-rename",
        isBpmnType(element, "bpmn:TextAnnotation") ? "Edit text" : "Rename",
        "edit",
        {
          shortcut: SHORTCUT_RENAME(),
          onSelect: () => actionDirectEdit(modeler),
        },
      ),
    );
  }
  if (canChangeType(modeler, element)) {
    edit.push(
      item(
        "bpmn-change-type",
        isBpmnType(element, "bpmn:SequenceFlow")
          ? "Change flow type…"
          : "Change type…",
        "arrow-swap",
        {
          shortcut: SHORTCUT_CHANGE_TYPE(),
          onSelect: () => void actionOpenReplacePopup(modeler, element, point),
        },
      ),
    );
  }
  const collapse = collapseActionFor(element);
  if (collapse) {
    edit.push(
      item(
        "bpmn-collapse",
        collapse.label,
        collapse.expanded ? "collapse-all" : "expand-all",
        { onSelect: () => actionCollapse(modeler, element) },
      ),
    );
  }
  const append = appendTargetsFor(element);
  if (append.length > 0) {
    edit.push(
      submenu(
        "bpmn-append",
        "Append",
        "add",
        append.map((target) =>
          item(target.id, target.label, "add", {
            onSelect: () => actionAppend(modeler, element, target),
          }),
        ),
      ),
    );
  }
  if (canAddTextAnnotationFor(element)) {
    edit.push(
      item("bpmn-add-annotation", "Add text annotation", "note", {
        onSelect: () =>
          actionAppend(modeler, element, { type: "bpmn:TextAnnotation" }),
      }),
    );
  }
  for (const action of laneActionsFor(element)) {
    if (action.id === "add-lane-above") {
      edit.push(
        item("bpmn-add-lane-above", action.label, "rows-plus-top", {
          onSelect: () => actionAddLane(modeler, element, "top"),
        }),
      );
    } else if (action.id === "add-lane-below") {
      edit.push(
        item("bpmn-add-lane-below", action.label, "rows-plus-bottom", {
          onSelect: () => actionAddLane(modeler, element, "bottom"),
        }),
      );
    } else if (action.id === "split-lane-two") {
      edit.push(
        item("bpmn-split-lane-two", action.label, "rows", {
          onSelect: () => actionSplitLane(modeler, element, 2),
        }),
      );
    } else {
      edit.push(
        item("bpmn-split-lane-three", action.label, "rows", {
          onSelect: () => actionSplitLane(modeler, element, 3),
        }),
      );
    }
  }

  const selection: ContextMenuEntry[] = [
    colorSubmenu(modeler, presets, toolbar.currentColorId),
  ];
  if (canLinkElement(element)) {
    selection.push(
      linkSubmenu(modeler, element, post, () => openPopover("link")),
    );
  }
  if (isResizableShape(element)) {
    selection.push(
      item("bpmn-size", "Size…", "resize", {
        onSelect: () => openPopover("size"),
      }),
    );
  }

  return {
    label: `${bpmnMenuLabel(element)} actions`,
    entries: groups(clipboardEntries(modeler), edit, selection, [
      deleteEntry(modeler, [element]),
    ]),
  };
}

/** Build the context-menu model for a right-click target or the canvas. */
export function buildBpmnContextMenu(
  input: BpmnContextMenuInput,
): BpmnContextMenuModel {
  if (!input.target) return buildCanvasMenu(input);
  if (input.selection.length > 1)
    return buildSelectionMenu(input, input.selection);
  return buildElementMenu(input, input.target);
}
