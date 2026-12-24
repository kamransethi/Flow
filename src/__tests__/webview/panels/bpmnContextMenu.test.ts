/** @jest-environment jsdom */
import { MessageType } from "../../../shared/messageTypes";
import {
  appendTargetsFor,
  bpmnMenuLabel,
  buildBpmnContextMenu,
  canAddTextAnnotationFor,
  canLinkElement,
  collapseActionFor,
  keepsNativeContextMenu,
  laneActionsFor,
  supportsLabelEditing,
} from "../../../webview/bpmn-panel/bpmnContextMenu";
import {
  actionAddLane,
  actionAppend,
  actionCollapse,
  actionDelete,
  actionOpenReplacePopup,
  actionSplitLane,
  canChangeType,
  canPasteFromClipboard,
  deletableElements,
} from "../../../webview/bpmn-panel/bpmnEditorControls";
import type { BpmnModelerLike } from "../../../webview/bpmn-panel/bpmnDocumentSync";
import type { BpmnElementLike } from "../../../webview/bpmn-panel/bpmnLinks";
import type { BpmnColorPreset } from "../../../webview/bpmn-panel/bpmnEditorControls";
import type {
  ContextMenuEntry,
  SubmenuEntry,
} from "../../../webview/core/uiDomContextMenu";
import type { MenuItemEntry } from "../../../webview/core/uiDomOverlays";
import { createMenu } from "../../../webview/core/uiDomOverlays";
import { formatShortcut } from "../../../webview/core/editorCommands";
import { orderContextMenuEntries } from "../../../webview/core/uiDomContextMenu";
import { FLOW_SPACE_EVENLY_COMMAND } from "../../../webview/bpmn-panel/bpmnResize";

const FLOW_NODE = ["bpmn:FlowNode", "bpmn:FlowElement", "bpmn:InteractionNode"];
const SUPERTYPES: Record<string, string[]> = {
  "bpmn:Task": ["bpmn:Activity", ...FLOW_NODE],
  "bpmn:UserTask": ["bpmn:Task", "bpmn:Activity", ...FLOW_NODE],
  "bpmn:ReceiveTask": ["bpmn:Task", "bpmn:Activity", ...FLOW_NODE],
  "bpmn:CallActivity": ["bpmn:Activity", ...FLOW_NODE],
  "bpmn:SubProcess": ["bpmn:Activity", ...FLOW_NODE],
  "bpmn:Transaction": ["bpmn:SubProcess", "bpmn:Activity", ...FLOW_NODE],
  "bpmn:StartEvent": ["bpmn:Event", ...FLOW_NODE],
  "bpmn:EndEvent": ["bpmn:Event", ...FLOW_NODE],
  "bpmn:IntermediateCatchEvent": ["bpmn:Event", ...FLOW_NODE],
  "bpmn:IntermediateThrowEvent": ["bpmn:Event", ...FLOW_NODE],
  "bpmn:BoundaryEvent": ["bpmn:Event", ...FLOW_NODE],
  "bpmn:ExclusiveGateway": ["bpmn:Gateway", ...FLOW_NODE],
  "bpmn:ParallelGateway": ["bpmn:Gateway", ...FLOW_NODE],
  "bpmn:EventBasedGateway": ["bpmn:Gateway", ...FLOW_NODE],
  "bpmn:Participant": ["bpmn:InteractionNode"],
  "bpmn:Lane": [],
  "bpmn:DataObjectReference": ["bpmn:FlowElement"],
  "bpmn:DataStoreReference": ["bpmn:FlowElement"],
  "bpmn:TextAnnotation": [],
  "bpmn:Group": [],
  "bpmn:SequenceFlow": ["bpmn:FlowElement"],
  "bpmn:MessageFlow": [],
  "bpmn:Association": [],
  "bpmn:DataInputAssociation": [],
  "bpmn:DataOutputAssociation": [],
  "bpmn:Process": [],
};

interface ElementOpts {
  id?: string;
  parent?: BpmnElementLike;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  labelTarget?: BpmnElementLike;
  children?: BpmnElementLike[];
  waypoints?: unknown[];
  bo?: Record<string, unknown>;
  di?: Record<string, unknown>;
}

function el(type: string, opts: ElementOpts = {}): BpmnElementLike {
  const bo = {
    $type: type,
    $instanceOf: (target: string) =>
      target === type || (SUPERTYPES[type] ?? []).includes(target),
    ...(opts.bo ?? {}),
  };
  return {
    id: opts.id ?? `${type.replace(/\W/g, "_")}_1`,
    type,
    x: opts.x ?? 0,
    y: opts.y ?? 0,
    width: opts.width ?? 100,
    height: opts.height ?? 80,
    parent: opts.parent,
    children: opts.children,
    waypoints: opts.waypoints,
    labelTarget: opts.labelTarget,
    businessObject: bo,
    di: {
      $type: "bpmndi:BPMNShape",
      isExpanded: true,
      isHorizontal: true,
      ...(opts.di ?? {}),
    },
  };
}

const PRESETS: BpmnColorPreset[] = [
  { id: "default", name: "Default", fill: "", stroke: "" },
  { id: "blue", name: "Blue", fill: "#dbeafe", stroke: "#1d4ed8" },
  { id: "green", name: "Green", fill: "#dcfce7", stroke: "#15803d" },
  { id: "amber", name: "Amber", fill: "#fef3c7", stroke: "#b45309" },
  { id: "red", name: "Red", fill: "#fee2e2", stroke: "#b91c1c" },
  { id: "violet", name: "Violet", fill: "#ede9fe", stroke: "#6d28d9" },
  { id: "slate", name: "Slate", fill: "#f1f5f9", stroke: "#475569" },
];

const linkedTask = () =>
  el("bpmn:Task", {
    id: "Task_1",
    di: {
      "background-color": "#dbeafe",
      "border-color": "#1d4ed8",
    },
    bo: {
      name: "Review",
      extensionElements: {
        values: [{ $type: "flow:Link", href: "https://example.com/review" }],
      },
    },
  });

const linkedFileTask = () =>
  el("bpmn:Task", {
    id: "Task_file",
    bo: {
      name: "Notes",
      extensionElements: {
        values: [{ $type: "flow:Link", href: "notes/process.md#start" }],
      },
    },
  });

interface FakeOptions {
  selection?: BpmnElementLike[];
  root?: BpmnElementLike;
  elements?: BpmnElementLike[];
  clipboard?: boolean;
  gridActive?: boolean;
  replaceable?: boolean | ((element: BpmnElementLike) => boolean);
  rulesAllowed?: (
    action: string,
    context: { elements?: BpmnElementLike[] },
  ) => unknown;
  deleteResult?: unknown;
}

function setup(opts: FakeOptions = {}) {
  const root = opts.root ?? el("bpmn:Process", { id: "Process_1" });
  const elements = opts.elements ?? [];
  let currentSelection = opts.selection ?? [];
  let clipboard = opts.clipboard ?? false;
  let gridActive = opts.gridActive ?? true;
  const trigger = jest.fn((action: string) => {
    if (action === "copy" || action === "cut" || action === "duplicate") {
      clipboard = true;
    }
  });
  const selection = {
    get: () => currentSelection,
    select: jest.fn((next: BpmnElementLike[]) => {
      currentSelection = next;
    }),
  };
  const rules = {
    allowed: jest.fn(
      (
        action: string,
        context: { elements?: BpmnElementLike[] } = {},
      ): unknown => {
        if (opts.rulesAllowed) return opts.rulesAllowed(action, context);
        const els = context.elements ?? [];
        if (action === "elements.align") {
          return els.length >= 2 ? els : false;
        }
        if (action === "elements.distribute") {
          return els.length >= 3 ? els : false;
        }
        if (action === "elements.delete") {
          if (opts.deleteResult !== undefined) {
            return typeof opts.deleteResult === "function"
              ? (opts.deleteResult as (els: BpmnElementLike[]) => unknown)(els)
              : opts.deleteResult;
          }
          return els;
        }
        return true;
      },
    ),
  };
  const canvas = {
    zoom: jest.fn(),
    viewbox: () => ({ x: 0, y: 0, width: 100, height: 100, scale: 1 }),
    getRootElement: () => root,
    focus: jest.fn(),
  };
  const modeling = {
    moveElements: jest.fn(),
    resizeShape: jest.fn(),
    updateProperties: jest.fn(),
    updateModdleProperties: jest.fn(),
    removeElements: jest.fn(),
    toggleCollapse: jest.fn(),
    addLane: jest.fn(),
    splitLane: jest.fn(),
  };
  const gridSnapping = {
    isActive: () => gridActive,
    toggleActive: jest.fn(() => {
      gridActive = !gridActive;
    }),
  };
  const popupMenu = {
    isEmpty: jest.fn((element: BpmnElementLike, provider: string) => {
      if (provider !== "bpmn-replace") return true;
      if (opts.replaceable === false) return true;
      if (typeof opts.replaceable === "function") {
        return !opts.replaceable(element);
      }
      return false;
    }),
    open: jest.fn(),
  };
  const elementFactory = {
    createShape: jest.fn(
      (attrs: { type: string } & Record<string, unknown>) =>
        ({
          id: `new_${attrs.type}`,
          businessObject: {
            $type: attrs.type,
            $instanceOf: (target: string) => target === attrs.type,
          },
          ...attrs,
        }) as unknown as BpmnElementLike,
    ),
  };
  const autoPlace = { append: jest.fn() };
  const bpmnReplace = { replaceElement: jest.fn() };
  const commandStack = {
    canUndo: () => true,
    canRedo: () => true,
    execute: jest.fn(),
  };
  const services: Record<string, unknown> = {
    selection,
    rules,
    canvas,
    modeling,
    moddle: {
      create: jest.fn((type: string, attrs?: Record<string, unknown>) => ({
        $type: type,
        ...(attrs ?? {}),
      })),
    },
    commandStack,
    gridSnapping,
    elementRegistry: {
      get: (id: string) =>
        [root, ...elements].find((element) => element.id === id),
      getAll: () => [root, ...elements],
    },
    clipboard: {
      isEmpty: () => !clipboard,
      get: () => (clipboard ? {} : undefined),
    },
    editorActions: { trigger },
    popupMenu,
    elementFactory,
    autoPlace,
    bpmnReplace,
  };
  const modeler = {
    importXML: jest.fn(async () => undefined),
    saveXML: jest.fn(async () => ({ xml: "" })),
    saveSVG: jest.fn(async () => ({ svg: "" })),
    destroy: jest.fn(),
    on: jest.fn(),
    off: jest.fn(),
    get: jest.fn((name: string) => {
      if (!(name in services)) throw new Error(`missing ${name}`);
      return services[name];
    }),
  } as unknown as BpmnModelerLike;
  return {
    modeler,
    root,
    selection,
    trigger,
    rules,
    canvas,
    modeling,
    gridSnapping,
    popupMenu,
    elementFactory,
    autoPlace,
    bpmnReplace,
    commandStack,
    setClipboard: (value: boolean) => {
      clipboard = value;
    },
  };
}

function walk(entries: readonly ContextMenuEntry[]): ContextMenuEntry[] {
  return entries.flatMap((entry) =>
    entry.type === "submenu" ? [entry, ...walk(entry.items)] : [entry],
  );
}

function findEntry(
  entries: readonly ContextMenuEntry[],
  id: string,
): MenuItemEntry {
  const found = walk(entries).find(
    (entry): entry is MenuItemEntry =>
      entry.type !== "separator" &&
      entry.type !== "label" &&
      entry.type !== "submenu" &&
      entry.type !== "strip" &&
      entry.id === id,
  );
  if (!found) throw new Error(`missing menu entry ${id}`);
  return found;
}

function findSubmenu(
  entries: readonly ContextMenuEntry[],
  id: string,
): SubmenuEntry {
  const found = walk(entries).find(
    (entry): entry is SubmenuEntry =>
      entry.type === "submenu" && entry.id === id,
  );
  if (!found) throw new Error(`missing menu submenu ${id}`);
  return found;
}

function hasEntry(entries: readonly ContextMenuEntry[], id: string): boolean {
  return walk(entries).some(
    (entry) =>
      entry.type !== "separator" &&
      entry.type !== "label" &&
      entry.type !== "strip" &&
      entry.id === id,
  );
}

function menuFor(
  modeler: BpmnModelerLike,
  target: BpmnElementLike | null,
  selection: BpmnElementLike[],
  opts: {
    post?: jest.Mock;
    openPopover?: jest.Mock;
    point?: { x: number; y: number };
  } = {},
) {
  return buildBpmnContextMenu({
    modeler,
    target,
    selection,
    presets: PRESETS,
    point: opts.point ?? { x: 42, y: 24 },
    post: opts.post ?? jest.fn(),
    openPopover: opts.openPopover ?? jest.fn(),
  });
}

function select(entry: MenuItemEntry): void {
  entry.onSelect?.(entry);
}

describe("BPMN context menu classification", () => {
  it("names every element family", () => {
    expect(bpmnMenuLabel(el("bpmn:StartEvent"))).toBe("Event");
    expect(bpmnMenuLabel(el("bpmn:Task"))).toBe("Task");
    expect(bpmnMenuLabel(el("bpmn:CallActivity"))).toBe("Call activity");
    expect(bpmnMenuLabel(el("bpmn:SubProcess"))).toBe("Sub-process");
    expect(bpmnMenuLabel(el("bpmn:ExclusiveGateway"))).toBe("Gateway");
    expect(bpmnMenuLabel(el("bpmn:Participant"))).toBe("Pool");
    expect(bpmnMenuLabel(el("bpmn:Lane"))).toBe("Lane");
    expect(bpmnMenuLabel(el("bpmn:DataObjectReference"))).toBe(
      "Data reference",
    );
    expect(bpmnMenuLabel(el("bpmn:TextAnnotation"))).toBe("Annotation");
    expect(bpmnMenuLabel(el("bpmn:Group"))).toBe("Group");
    expect(bpmnMenuLabel(el("bpmn:SequenceFlow"))).toBe("Sequence flow");
    expect(bpmnMenuLabel(el("bpmn:Association"))).toBe("Connection");
    expect(
      bpmnMenuLabel(el("bpmn:ExclusiveGateway", { bo: { $type: "" } })),
    ).toBe("Gateway");
  });

  it("builds append targets from the context-pad rules", () => {
    const task = el("bpmn:Task");
    expect(appendTargetsFor(task).map((target) => target.label)).toEqual([
      "Append task",
      "Append gateway",
      "Append end event",
      "Append intermediate/boundary event",
    ]);
    const eventBased = el("bpmn:EventBasedGateway");
    expect(appendTargetsFor(eventBased)).toHaveLength(5);
    expect(appendTargetsFor(eventBased)[1]).toMatchObject({
      type: "bpmn:IntermediateCatchEvent",
      eventDefinitionType: "bpmn:MessageEventDefinition",
    });
    const compensation = el("bpmn:BoundaryEvent", {
      bo: {
        eventDefinitions: [{ $type: "bpmn:CompensateEventDefinition" }],
      },
    });
    expect(appendTargetsFor(compensation)).toEqual([
      {
        id: "append.compensation-activity",
        label: "Append compensation activity",
        type: "bpmn:Task",
        options: { isForCompensation: true },
      },
    ]);
    expect(appendTargetsFor(el("bpmn:EndEvent"))).toEqual([]);
    expect(
      appendTargetsFor(
        el("bpmn:SubProcess", { bo: { triggeredByEvent: true } }),
      ),
    ).toEqual([]);
    expect(
      appendTargetsFor(
        el("bpmn:IntermediateThrowEvent", {
          bo: {
            eventDefinitions: [{ $type: "bpmn:LinkEventDefinition" }],
          },
        }),
      ),
    ).toEqual([]);
    expect(appendTargetsFor(el("bpmn:IntermediateCatchEvent"))).toHaveLength(4);
  });

  it("tells which elements can be edited, linked and annotated", () => {
    expect(supportsLabelEditing(el("bpmn:Task"))).toBe(true);
    expect(supportsLabelEditing(el("bpmn:TextAnnotation"))).toBe(true);
    expect(supportsLabelEditing(el("bpmn:SequenceFlow"))).toBe(true);
    expect(supportsLabelEditing(el("bpmn:Association"))).toBe(false);
    expect(canAddTextAnnotationFor(el("bpmn:Task"))).toBe(true);
    expect(canAddTextAnnotationFor(el("bpmn:SequenceFlow"))).toBe(true);
    expect(canAddTextAnnotationFor(el("bpmn:TextAnnotation"))).toBe(false);
    expect(canLinkElement(el("bpmn:Task"))).toBe(true);
    expect(
      canLinkElement(
        el("bpmn:Label" as string, { labelTarget: el("bpmn:Task") }),
      ),
    ).toBe(false);
  });

  it("derives lane actions and collapse labels from bpmn-js DiUtil rules", () => {
    const pool = (height: number, extra: Partial<ElementOpts> = {}) =>
      el("bpmn:Participant", {
        height,
        bo: { processRef: { $type: "bpmn:Process" } },
        ...extra,
      });
    expect(laneActionsFor(pool(200)).map((a) => a.id)).toEqual([
      "add-lane-above",
      "add-lane-below",
      "split-lane-two",
      "split-lane-three",
    ]);
    expect(laneActionsFor(pool(140)).map((a) => a.id)).toEqual([
      "add-lane-above",
      "add-lane-below",
      "split-lane-two",
    ]);
    expect(laneActionsFor(pool(100)).map((a) => a.id)).toEqual([
      "add-lane-above",
      "add-lane-below",
    ]);
    expect(
      laneActionsFor(
        pool(200, {
          children: [el("bpmn:Lane"), el("bpmn:Lane")],
        }),
      ).map((a) => a.id),
    ).toEqual(["add-lane-above", "add-lane-below"]);
    expect(
      laneActionsFor(
        pool(200, {
          di: { isHorizontal: false },
          width: 130,
        }),
      ).map((a) => a.id),
    ).toEqual(["add-lane-above", "add-lane-below", "split-lane-two"]);
    expect(laneActionsFor(el("bpmn:Participant", { height: 200 }))).toEqual([]);
    expect(collapseActionFor(pool(200))?.label).toBe("Collapse pool");
    expect(collapseActionFor(el("bpmn:Participant"))?.label).toBe(
      "Expand pool",
    );
    expect(collapseActionFor(el("bpmn:SubProcess"))?.label).toBe(
      "Collapse sub-process",
    );
    expect(
      collapseActionFor(el("bpmn:SubProcess", { di: { isExpanded: false } }))
        ?.label,
    ).toBe("Expand sub-process");
    expect(collapseActionFor(el("bpmn:Task"))).toBeNull();
    expect(laneActionsFor(el("bpmn:Lane", { height: 180 }))).toHaveLength(4);
  });

  it("keeps the native menu in inputs, direct editing, search, popup and badges", () => {
    const host = document.createElement("div");
    host.innerHTML = `
      <div class="djs-element"><div class="djs-visual">canvas</div></div>
      <div class="djs-direct-editing-parent"><div class="djs-direct-editing-content" contenteditable="true">edit</div></div>
      <div class="djs-popup"><button>item</button></div>
      <div class="djs-search-container"><input value="x" /></div>
      <div class="djs-palette"><div class="entry">task</div></div>
      <button class="bpmn-link-badge">link</button>
    `;
    document.body.append(host);
    const get = (selector: string) => host.querySelector(selector) as Element;
    expect(keepsNativeContextMenu(get(".djs-visual"))).toBe(false);
    expect(keepsNativeContextMenu(get(".djs-direct-editing-content"))).toBe(
      true,
    );
    expect(keepsNativeContextMenu(get(".djs-popup button"))).toBe(true);
    expect(keepsNativeContextMenu(get("input"))).toBe(true);
    expect(keepsNativeContextMenu(get(".djs-palette .entry"))).toBe(true);
    expect(keepsNativeContextMenu(get(".bpmn-link-badge"))).toBe(true);
    expect(keepsNativeContextMenu(null)).toBe(false);
    host.remove();
  });
});

describe("BPMN context menu model", () => {
  it("builds the full task menu with clipboard, edit, color/link/size and danger delete", () => {
    const item = linkedTask();
    const fake = setup({ selection: [item], elements: [item] });
    const model = menuFor(fake.modeler, item, [item]);
    expect(model.label).toBe("Task actions");
    const top = model.entries.filter(
      (entry): entry is MenuItemEntry =>
        entry.type !== "separator" && entry.type !== "label",
    );
    expect(top.map((entry) => entry.label)).toEqual([
      "Cut",
      "Copy",
      "Paste",
      "Duplicate",
      "Rename",
      "Change type…",
      "Append",
      "Add text annotation",
      "Color",
      "Link",
      "Size…",
      "Delete",
    ]);
    expect(findEntry(model.entries, "bpmn-clipboard.cut").shortcut).toBe(
      formatShortcut({ mod: true, key: "X" }),
    );
    expect(findEntry(model.entries, "bpmn-clipboard.duplicate").shortcut).toBe(
      formatShortcut({ mod: true, key: "D" }),
    );
    expect(findEntry(model.entries, "bpmn-clipboard.paste")).toMatchObject({
      disabled: true,
      disabledReason: "Copy or cut elements first",
    });
    expect(findEntry(model.entries, "bpmn-rename").shortcut).toBe(
      formatShortcut({ key: "E" }),
    );
    expect(findEntry(model.entries, "bpmn-change-type").shortcut).toBe(
      formatShortcut({ key: "R" }),
    );
    const color = findSubmenu(model.entries, "bpmn-color");
    const colors = color.items.filter(
      (entry): entry is MenuItemEntry => entry.type === "radio",
    );
    expect(colors.map((entry) => entry.label)).toEqual(
      PRESETS.map((preset) => preset.name),
    );
    expect(
      colors.find((entry) => entry.id === "bpmn-color.blue"),
    ).toMatchObject({
      checked: true,
      swatch: { fill: "#dbeafe", stroke: "#1d4ed8" },
    });
    expect(colors.find((entry) => entry.id === "bpmn-color.red")?.checked).toBe(
      false,
    );
    expect(colors[0].swatch).toEqual({
      fill: "transparent",
      stroke: "var(--color-border-strong)",
    });
    const link = findSubmenu(model.entries, "bpmn-link");
    expect(
      link.items
        .filter((entry) => entry.type !== "separator")
        .map((entry) => (entry.type === "item" ? entry.label : "")),
    ).toEqual(["Edit link…", "Open link", "Remove link"]);
    expect(findEntry(link.items, "bpmn-link.remove")).toMatchObject({
      danger: true,
    });
    const orderedLink = orderContextMenuEntries(link.items);
    expect(orderedLink[orderedLink.length - 1]).toMatchObject({
      id: "bpmn-link.remove",
      danger: true,
    });
    expect(findEntry(model.entries, "bpmn-delete")).toMatchObject({
      danger: true,
      disabled: false,
    });
    const ordered = orderContextMenuEntries(model.entries);
    expect(ordered[ordered.length - 1]).toMatchObject({
      id: "bpmn-delete",
      danger: true,
    });
  });

  it("wires every task action to bpmn-js services", () => {
    const item = linkedTask();
    const fake = setup({
      selection: [item],
      elements: [item],
      clipboard: true,
    });
    const post = jest.fn();
    const openPopover = jest.fn();
    const model = menuFor(fake.modeler, item, [item], { post, openPopover });
    select(findEntry(model.entries, "bpmn-clipboard.cut"));
    select(findEntry(model.entries, "bpmn-clipboard.copy"));
    select(findEntry(model.entries, "bpmn-clipboard.paste"));
    select(findEntry(model.entries, "bpmn-clipboard.duplicate"));
    expect(fake.trigger).toHaveBeenCalledWith("cut");
    expect(fake.trigger).toHaveBeenCalledWith("copy");
    expect(fake.trigger).toHaveBeenCalledWith("paste");
    expect(fake.trigger).toHaveBeenCalledWith("duplicate");
    select(findEntry(model.entries, "bpmn-rename"));
    expect(fake.trigger).toHaveBeenCalledWith("directEditing");
    select(findEntry(model.entries, "bpmn-change-type"));
    expect(fake.popupMenu.open).toHaveBeenCalledWith(
      item,
      "bpmn-replace",
      { x: 42, y: 24, cursor: { x: 42, y: 24 } },
      expect.objectContaining({ search: true, title: "Change element" }),
    );
    select(findEntry(model.entries, "append.append-task"));
    expect(fake.elementFactory.createShape).toHaveBeenCalledWith({
      type: "bpmn:Task",
    });
    expect(fake.autoPlace.append).toHaveBeenCalledWith(
      item,
      expect.objectContaining({ type: "bpmn:Task" }),
    );
    select(findEntry(model.entries, "bpmn-add-annotation"));
    expect(fake.autoPlace.append).toHaveBeenLastCalledWith(
      item,
      expect.objectContaining({ type: "bpmn:TextAnnotation" }),
    );
    select(findEntry(model.entries, "bpmn-color.green"));
    expect(fake.trigger).toHaveBeenCalledWith("setColor", {
      fill: "#dcfce7",
      stroke: "#15803d",
    });
    select(findEntry(model.entries, "bpmn-link.edit"));
    expect(openPopover).toHaveBeenCalledWith("link");
    select(findEntry(model.entries, "bpmn-link.open"));
    expect(post).toHaveBeenCalledWith({
      type: MessageType.OPEN_EXTERNAL_LINK,
      url: "https://example.com/review",
    });
    select(findEntry(model.entries, "bpmn-link.remove"));
    expect(fake.modeling.updateProperties).toHaveBeenCalledWith(item, {
      extensionElements: undefined,
    });
    select(findEntry(model.entries, "bpmn-size"));
    expect(openPopover).toHaveBeenCalledWith("size");
    select(findEntry(model.entries, "bpmn-delete"));
    expect(fake.modeling.removeElements).toHaveBeenCalledWith([item]);

    const fileItem = linkedFileTask();
    const fileFake = setup({ selection: [fileItem], elements: [fileItem] });
    const filePost = jest.fn();
    const fileMenu = menuFor(fileFake.modeler, fileItem, [fileItem], {
      post: filePost,
    });
    select(findEntry(fileMenu.entries, "bpmn-link.open"));
    expect(filePost).toHaveBeenCalledWith({
      type: MessageType.OPEN_FILE_LINK,
      path: "notes/process.md#start",
    });
  });

  it("adapts each element family's menu and hides inapplicable items", () => {
    const cases: Array<{
      element: BpmnElementLike;
      has: string[];
      missing: string[];
      replaceable?: boolean | ((element: BpmnElementLike) => boolean);
    }> = [
      {
        element: el("bpmn:StartEvent"),
        has: [
          "bpmn-rename",
          "bpmn-change-type",
          "bpmn-append",
          "bpmn-add-annotation",
          "bpmn-color",
          "bpmn-link",
          "bpmn-size",
          "bpmn-delete",
        ],
        missing: ["bpmn-collapse", "bpmn-add-lane-above"],
      },
      {
        element: el("bpmn:EndEvent"),
        has: ["bpmn-rename", "bpmn-change-type", "bpmn-add-annotation"],
        missing: ["bpmn-append"],
      },
      {
        element: el("bpmn:ExclusiveGateway"),
        has: ["bpmn-change-type", "bpmn-append", "bpmn-link"],
        missing: ["bpmn-size", "bpmn-collapse"],
      },
      {
        element: el("bpmn:SubProcess"),
        has: ["bpmn-collapse", "bpmn-append", "bpmn-change-type"],
        missing: [],
      },
      {
        element: el("bpmn:Participant", {
          height: 200,
          bo: { processRef: { $type: "bpmn:Process" } },
        }),
        has: [
          "bpmn-collapse",
          "bpmn-change-type",
          "bpmn-add-lane-above",
          "bpmn-add-lane-below",
          "bpmn-split-lane-two",
          "bpmn-split-lane-three",
          "bpmn-size",
        ],
        missing: [],
      },
      {
        element: el("bpmn:Lane", { height: 200 }),
        replaceable: false,
        has: ["bpmn-rename", "bpmn-add-lane-above", "bpmn-split-lane-three"],
        missing: ["bpmn-change-type"],
      },
      {
        element: el("bpmn:DataObjectReference"),
        has: ["bpmn-rename", "bpmn-change-type", "bpmn-add-annotation"],
        missing: ["bpmn-size", "bpmn-append"],
      },
      {
        element: el("bpmn:Group"),
        replaceable: false,
        has: ["bpmn-rename", "bpmn-size"],
        missing: ["bpmn-change-type", "bpmn-append"],
      },
      {
        element: el("bpmn:SequenceFlow", { waypoints: [] }),
        has: ["bpmn-change-type", "bpmn-add-annotation", "bpmn-rename"],
        missing: ["bpmn-size", "bpmn-append"],
      },
      {
        element: el("bpmn:MessageFlow", { waypoints: [] }),
        replaceable: false,
        has: ["bpmn-rename", "bpmn-add-annotation", "bpmn-link"],
        missing: ["bpmn-change-type", "bpmn-size", "bpmn-append"],
      },
      {
        element: el("bpmn:Association", { waypoints: [] }),
        replaceable: false,
        has: ["bpmn-color", "bpmn-link", "bpmn-delete"],
        missing: [
          "bpmn-rename",
          "bpmn-change-type",
          "bpmn-add-annotation",
          "bpmn-size",
        ],
      },
    ];
    for (const testCase of cases) {
      const fake = setup({
        selection: [testCase.element],
        elements: [testCase.element],
        replaceable: testCase.replaceable,
      });
      const model = menuFor(fake.modeler, testCase.element, [testCase.element]);
      for (const id of testCase.has) {
        expect(hasEntry(model.entries, id)).toBe(true);
      }
      for (const id of testCase.missing) {
        expect(hasEntry(model.entries, id)).toBe(false);
      }
    }
    const annotation = el("bpmn:TextAnnotation", { bo: { text: "Note" } });
    const annotationFake = setup({
      selection: [annotation],
      elements: [annotation],
      replaceable: false,
    });
    const annotationMenu = menuFor(annotationFake.modeler, annotation, [
      annotation,
    ]);
    expect(findEntry(annotationMenu.entries, "bpmn-rename").label).toBe(
      "Edit text",
    );
    expect(hasEntry(annotationMenu.entries, "bpmn-change-type")).toBe(false);
    expect(hasEntry(annotationMenu.entries, "bpmn-append")).toBe(false);

    const flow = el("bpmn:SequenceFlow", { waypoints: [] });
    const flowFake = setup({
      selection: [flow],
      elements: [flow],
      replaceable: true,
    });
    const flowMenu = menuFor(flowFake.modeler, flow, [flow]);
    expect(findEntry(flowMenu.entries, "bpmn-change-type").label).toBe(
      "Change flow type…",
    );
  });

  it("explains disabled actions and hides link actions without a link", () => {
    const item = el("bpmn:Task");
    const fake = setup({
      selection: [item],
      elements: [item],
      deleteResult: false,
    });
    const model = menuFor(fake.modeler, item, [item]);
    expect(findEntry(model.entries, "bpmn-delete")).toMatchObject({
      disabled: true,
      disabledReason: "This element cannot be deleted",
    });
    const link = findSubmenu(model.entries, "bpmn-link");
    expect(link.items).toHaveLength(1);
    expect(findEntry(link.items, "bpmn-link.edit").label).toBe("Edit link…");
    expect(hasEntry(link.items, "bpmn-link.open")).toBe(false);
    expect(hasEntry(link.items, "bpmn-link.remove")).toBe(false);

    const noReplaceFake = setup({
      selection: [item],
      elements: [item],
      replaceable: false,
    });
    expect(
      hasEntry(
        menuFor(noReplaceFake.modeler, item, [item]).entries,
        "bpmn-change-type",
      ),
    ).toBe(false);
  });

  it("builds the multi-selection menu with arrange actions and reasons", () => {
    const a = el("bpmn:Task", { id: "A", x: 0, y: 0 });
    const b = el("bpmn:Task", { id: "B", x: 200, y: 0 });
    const c = el("bpmn:Task", { id: "C", x: 600, y: 0 });
    const fake = setup({ selection: [a, b, c], elements: [a, b, c] });
    const model = menuFor(fake.modeler, a, [a, b, c]);
    expect(model.label).toBe("Selection actions");
    expect(hasEntry(model.entries, "bpmn-rename")).toBe(false);
    expect(hasEntry(model.entries, "bpmn-size")).toBe(false);
    const align = findSubmenu(model.entries, "bpmn-align");
    expect(align.disabled).toBe(false);
    expect(
      align.items
        .filter((entry) => entry.type === "item")
        .map((entry) => (entry as MenuItemEntry).label),
    ).toEqual([
      "Align left",
      "Align center",
      "Align right",
      "Align top",
      "Align middle",
      "Align bottom",
    ]);
    expect(
      findEntry(model.entries, "bpmn-distribute.horizontal").disabled,
    ).toBe(false);
    expect(
      findEntry(model.entries, "bpmn-space-evenly.horizontal").disabled,
    ).toBe(false);
    expect(findEntry(model.entries, "bpmn-delete-selection")).toMatchObject({
      label: "Delete selection",
      danger: true,
    });
    select(findEntry(align.items, "bpmn-align.center"));
    expect(fake.trigger).toHaveBeenCalledWith("alignElements", {
      type: "center",
    });
    select(findEntry(model.entries, "bpmn-distribute.vertical"));
    expect(fake.trigger).toHaveBeenCalledWith("distributeElements", {
      type: "vertical",
    });
    select(findEntry(model.entries, "bpmn-space-evenly.horizontal"));
    expect(fake.commandStack.execute).toHaveBeenCalledWith(
      FLOW_SPACE_EVENLY_COMMAND,
      expect.objectContaining({ moves: expect.any(Array) }),
    );
    select(findEntry(model.entries, "bpmn-delete-selection"));
    expect(fake.modeling.removeElements).toHaveBeenCalledWith([a, b, c]);

    const twoFake = setup({ selection: [a, b], elements: [a, b] });
    const twoModel = menuFor(twoFake.modeler, a, [a, b]);
    expect(
      findEntry(twoModel.entries, "bpmn-distribute.horizontal"),
    ).toMatchObject({
      disabled: true,
      disabledReason: "Select at least three eligible elements to distribute",
    });
    expect(
      findEntry(twoModel.entries, "bpmn-space-evenly.horizontal"),
    ).toMatchObject({
      disabled: true,
      disabledReason: "Select at least three eligible shapes to space evenly",
    });
    const noAlignFake = setup({
      selection: [a, b],
      elements: [a, b],
      rulesAllowed: (action) => (action === "elements.align" ? false : true),
    });
    const noAlignMenu = menuFor(noAlignFake.modeler, a, [a, b]);
    expect(findSubmenu(noAlignMenu.entries, "bpmn-align")).toMatchObject({
      disabled: true,
      disabledReason: "Select at least two alignable shapes to align",
    });
  });

  it("builds the canvas menu and runs its diagram-level actions", () => {
    const root = el("bpmn:Process", { id: "Process_1" });
    const fake = setup({ root, elements: [], gridActive: true });
    const post = jest.fn();
    const model = menuFor(fake.modeler, null, [], { post });
    expect(model.label).toBe("Canvas actions");
    const labels = model.entries
      .filter(
        (entry): entry is MenuItemEntry =>
          entry.type !== "separator" && entry.type !== "label",
      )
      .map((entry) => entry.label);
    expect(labels).toEqual([
      "Paste",
      "Select all",
      "Move to origin",
      "Grid snapping",
      "Fit diagram",
      "Reset zoom to 100%",
    ]);
    expect(findEntry(model.entries, "bpmn-clipboard.paste")).toMatchObject({
      disabled: true,
      disabledReason: "Copy or cut elements first",
    });
    expect(findEntry(model.entries, "bpmn-select-all").shortcut).toBe(
      formatShortcut({ mod: true, key: "A" }),
    );
    expect(findEntry(model.entries, "bpmn-move-origin")).toMatchObject({
      disabled: true,
      disabledReason: "The diagram has no movable elements",
    });
    expect(findEntry(model.entries, "bpmn-grid-snapping")).toMatchObject({
      type: "checkbox",
      checked: true,
    });
    select(findEntry(model.entries, "bpmn-select-all"));
    expect(fake.trigger).toHaveBeenCalledWith("selectElements");
    select(findEntry(model.entries, "bpmn-grid-snapping"));
    expect(fake.gridSnapping.toggleActive).toHaveBeenCalled();
    select(findEntry(model.entries, "bpmn-fit"));
    expect(fake.canvas.zoom).toHaveBeenCalledWith("fit-viewport");
    select(findEntry(model.entries, "bpmn-zoom-reset"));
    expect(fake.trigger).toHaveBeenCalledWith("zoom", { value: 1 });

    const task = el("bpmn:Task", { parent: root });
    const withTask = setup({
      root,
      elements: [task],
      clipboard: true,
    });
    const taskMenu = menuFor(withTask.modeler, null, []);
    expect(findEntry(taskMenu.entries, "bpmn-clipboard.paste").disabled).toBe(
      false,
    );
    select(findEntry(taskMenu.entries, "bpmn-clipboard.paste"));
    expect(withTask.trigger).toHaveBeenCalledWith("paste");
    expect(findEntry(taskMenu.entries, "bpmn-move-origin").disabled).toBe(
      false,
    );
    select(findEntry(taskMenu.entries, "bpmn-move-origin"));
    expect(withTask.trigger).toHaveBeenCalledWith("moveToOrigin");
  });
});

describe("BPMN editor controls for menus", () => {
  it("handles clipboard, deletion, replace and append state", () => {
    const task = el("bpmn:Task");
    const fake = setup({ selection: [task], elements: [task] });
    expect(canPasteFromClipboard(fake.modeler)).toBe(false);
    fake.setClipboard(true);
    expect(canPasteFromClipboard(fake.modeler)).toBe(true);
    expect(deletableElements(fake.modeler, [task])).toEqual([task]);
    expect(actionDelete(fake.modeler, [task])).toBe(true);
    expect(fake.modeling.removeElements).toHaveBeenCalledWith([task]);
    expect(canChangeType(fake.modeler, task)).toBe(true);
    expect(actionOpenReplacePopup(fake.modeler, task, { x: 1, y: 2 })).toBe(
      true,
    );
    expect(fake.popupMenu.open).toHaveBeenCalled();
    expect(actionAppend(fake.modeler, task, { type: "bpmn:Task" })).toBe(true);
    expect(fake.autoPlace.append).toHaveBeenCalled();
    expect(actionCollapse(fake.modeler, el("bpmn:SubProcess"))).toBe(true);
    expect(fake.modeling.toggleCollapse).toHaveBeenCalled();
    const pool = el("bpmn:Participant", {
      bo: { processRef: { $type: "bpmn:Process" } },
    });
    expect(actionCollapse(fake.modeler, pool)).toBe(true);
    expect(fake.bpmnReplace.replaceElement).toHaveBeenCalledWith(pool, {
      type: "bpmn:Participant",
      isExpanded: false,
    });
    expect(actionAddLane(fake.modeler, pool, "top")).toBe(true);
    expect(fake.modeling.addLane).toHaveBeenCalledWith(pool, "top");
    expect(actionSplitLane(fake.modeler, pool, 2)).toBe(true);
    expect(fake.modeling.splitLane).toHaveBeenCalledWith(pool, 2);
  });

  it("handles rule subsets and missing services without throwing", () => {
    const task = el("bpmn:Task");
    const subsetFake = setup({
      selection: [task],
      elements: [task],
      deleteResult: [],
    });
    expect(deletableElements(subsetFake.modeler, [task])).toEqual([]);
    expect(actionDelete(subsetFake.modeler, [task])).toBe(false);
    const emptyFake = setup({});
    const emptyModeler = {
      importXML: jest.fn(),
      saveXML: jest.fn(),
      saveSVG: jest.fn(),
      destroy: jest.fn(),
      on: jest.fn(),
      off: jest.fn(),
      get: jest.fn(() => {
        throw new Error("missing");
      }),
    } as unknown as BpmnModelerLike;
    expect(canPasteFromClipboard(emptyModeler)).toBe(false);
    expect(deletableElements(emptyModeler, [])).toEqual([]);
    expect(actionDelete(emptyModeler, [task])).toBe(false);
    expect(canChangeType(emptyModeler, task)).toBe(false);
    expect(actionOpenReplacePopup(emptyModeler, task, { x: 0, y: 0 })).toBe(
      false,
    );
    expect(actionAppend(emptyModeler, task, { type: "bpmn:Task" })).toBe(false);
    expect(actionAddLane(emptyModeler, task, "bottom")).toBe(false);
    expect(actionSplitLane(emptyModeler, task, 2)).toBe(false);
    expect(actionCollapse(emptyModeler, task)).toBe(false);
    expect(emptyFake.modeler).toBeDefined();
  });

  it("renders optional swatches on shared menu items", () => {
    const { el: menuEl } = createMenu([
      {
        type: "radio",
        id: "color-blue",
        label: "Blue",
        checked: true,
        swatch: { fill: "#dbeafe", stroke: "#1d4ed8" },
      },
      {
        type: "item",
        id: "color-reset",
        label: "Default",
        swatch: { fill: "transparent", stroke: "var(--color-border-strong)" },
      },
    ]);
    const swatches = menuEl.querySelectorAll<HTMLElement>(".ui-menu-swatch");
    expect(swatches).toHaveLength(2);
    expect(swatches[0].style.background).toBe("rgb(219, 234, 254)");
    expect(swatches[0].style.borderColor).toBe("rgb(29, 78, 216)");
    expect(swatches[0].getAttribute("aria-hidden")).toBe("true");
    expect(
      menuEl
        .querySelector(".ui-menu-item[data-id='color-blue']")
        ?.getAttribute("aria-checked"),
    ).toBe("true");
  });
});
