/** @jest-environment jsdom */

/**
 * BPMN panel (spec 125 WP-C2, UX review P-19/P-20):
 *  - document changes are applied in place (no webview reload): the modeler
 *    is created once, zoom and selection survive an external change;
 *  - file mode reports edits for VS Code's dirty state, block mode has
 *    Cancel / Apply to note;
 *  - import and apply errors are shown with InlineError;
 *  - previews render off-screen in the current webview.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MessageType } from "../../../shared/messageTypes";
import {
  createChangeReporter,
  importInPlace,
  type BpmnModelerLike,
  type BpmnViewbox,
} from "../../../webview/bpmn-panel/bpmnDocumentSync";
import { BpmnApp } from "../../../webview/bpmn-panel/BpmnApp";
import {
  OFFSCREEN_HOST_STYLE,
  renderBpmnSvgOffscreen,
} from "../../../webview/bpmn-panel/offscreenPreview";
import {
  handleBpmnRenderPreview,
  loadBpmnPreviewApi,
  resetBpmnPreviewLoader,
} from "../../../webview/bpmn-panel/previewLoader";

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

class FakeModeler implements BpmnModelerLike {
  static created = 0;
  xml = "";
  box: BpmnViewbox = { x: 0, y: 0, width: 100, height: 100 };
  selected: Array<Record<string, unknown> & { id: string }> = [];
  elements = new Map<string, Record<string, unknown> & { id: string }>();
  extraServices: Record<string, unknown> = {};
  listeners = new Map<string, Array<() => void>>();
  importXML = jest.fn(async (xml: string) => {
    if (xml.includes("broken")) throw new Error("unparsable content");
    this.xml = xml;
    // An import resets the view, like bpmn-js does.
    this.box = { x: 0, y: 0, width: 999, height: 999 };
    this.selected = [];
  });
  createDiagram = jest.fn(async () => {
    this.xml = "<new/>";
  });
  saveXML = jest.fn(async () => ({ xml: this.xml }));
  saveSVG = jest.fn(async () => ({ svg: "<svg/>" }));
  destroy = jest.fn();
  canvas = {
    zoom: jest.fn(),
    viewbox: (box?: BpmnViewbox) => {
      if (box) this.box = { ...box };
      return this.box;
    },
  };
  selection = {
    get: () => this.selected,
    select: (els: Array<Record<string, unknown> & { id: string }>) => {
      this.selected = els;
      this.emit("selection.changed");
    },
  };
  constructor() {
    FakeModeler.created++;
  }
  get<T>(name: string): T {
    if (name in this.extraServices) return this.extraServices[name] as T;
    const services: Record<string, unknown> = {
      canvas: this.canvas,
      selection: this.selection,
      elementRegistry: { get: (id: string) => this.elements.get(id) },
    };
    return services[name] as T;
  }
  on(event: string, cb: () => void): void {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), cb]);
  }
  off(event: string, cb: () => void): void {
    this.listeners.set(
      event,
      (this.listeners.get(event) ?? []).filter((l) => l !== cb),
    );
  }
  emit(event: string): void {
    for (const l of this.listeners.get(event) ?? []) l();
  }
}

const flush = () => act(async () => new Promise((r) => setTimeout(r, 0)));

describe("bpmnDocumentSync", () => {
  it("importInPlace keeps the viewbox and the selection", async () => {
    const m = new FakeModeler();
    m.xml = "<a/>";
    m.box = { x: 10, y: 20, width: 300, height: 200 };
    m.elements.set("Task_1", { id: "Task_1" });
    m.selected = [{ id: "Task_1" }, { id: "Gone" }];

    await importInPlace(m, "<b/>");

    expect(m.importXML).toHaveBeenCalledWith("<b/>");
    expect(m.box).toEqual({ x: 10, y: 20, width: 300, height: 200 });
    expect(m.selected).toEqual([{ id: "Task_1" }]);
  });

  it("reports each edit once and skips unchanged XML", async () => {
    const m = new FakeModeler();
    const report = jest.fn();
    const reporter = createChangeReporter(m, report, jest.fn());
    m.xml = "<one/>";
    m.emit("commandStack.changed");
    await reporter.flush();
    m.emit("commandStack.changed"); // same XML
    await reporter.flush();
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith("<one/>");
    expect(reporter.lastReported()).toBe("<one/>");
    reporter.dispose();
    m.xml = "<two/>";
    m.emit("commandStack.changed");
    await Promise.resolve();
    expect(report).toHaveBeenCalledTimes(1);
  });

  it("reports serialisation errors", async () => {
    const m = new FakeModeler();
    m.saveXML.mockRejectedValueOnce(new Error("bad state"));
    const onError = jest.fn();
    const reporter = createChangeReporter(m, jest.fn(), onError);
    await reporter.flush();
    expect(onError).toHaveBeenCalledWith("bad state");
  });
});

describe("BpmnApp", () => {
  let host: HTMLDivElement;
  let root: Root;
  let modeler: FakeModeler;
  const posted: Array<Record<string, unknown>> = [];
  const post = (m: unknown) => posted.push(m as Record<string, unknown>);
  const createModeler = async () => {
    modeler = new FakeModeler();
    return modeler;
  };

  beforeEach(() => {
    posted.length = 0;
    FakeModeler.created = 0;
    document.title = "";
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
  });

  async function mount(props: {
    content: string;
    mode: "file" | "block";
  }): Promise<void> {
    await act(async () => {
      root.render(
        <BpmnApp
          {...props}
          requestId="r1"
          post={post}
          createModeler={createModeler}
        />,
      );
    });
    await flush();
  }

  function hostMessage(data: unknown): Promise<void> {
    return act(async () => {
      window.dispatchEvent(new MessageEvent("message", { data }));
      await new Promise((r) => setTimeout(r, 0));
    });
  }

  it("file mode: an edit posts MODELER_DOCUMENT_CHANGED for VS Code's dirty state", async () => {
    await mount({ content: "<a/>", mode: "file" });
    modeler.xml = "<edited/>";
    await act(async () => modeler.emit("commandStack.changed"));
    await flush();
    expect(posted).toContainEqual({
      type: MessageType.MODELER_DOCUMENT_CHANGED,
      format: "bpmn",
      content: "<edited/>",
    });
    expect(posted.some((m) => m.type === MessageType.MODELER_PANEL_SAVE)).toBe(
      false,
    );
  });

  it("file mode: an external change is imported in place, not by reloading", async () => {
    await mount({ content: "<a/>", mode: "file" });
    modeler.box = { x: 5, y: 6, width: 70, height: 80 };
    modeler.elements.set("Task_1", { id: "Task_1" });
    modeler.selected = [{ id: "Task_1" }];

    await hostMessage({
      type: MessageType.MODELER_DOCUMENT_UPDATE,
      format: "bpmn",
      content: "<b/>",
    });

    expect(FakeModeler.created).toBe(1);
    expect(modeler.destroy).not.toHaveBeenCalled();
    expect(modeler.importXML).toHaveBeenLastCalledWith("<b/>");
    expect(modeler.box).toEqual({ x: 5, y: 6, width: 70, height: 80 });
    expect(modeler.selected).toEqual([{ id: "Task_1" }]);
  });

  it("file mode: the host echo of our own edit is ignored", async () => {
    await mount({ content: "<a/>", mode: "file" });
    modeler.xml = "<mine/>";
    await act(async () => modeler.emit("commandStack.changed"));
    await flush();
    const imports = modeler.importXML.mock.calls.length;
    await hostMessage({
      type: MessageType.MODELER_DOCUMENT_UPDATE,
      format: "bpmn",
      content: "<mine/>",
    });
    expect(modeler.importXML.mock.calls.length).toBe(imports);
  });

  it("an empty file starts a new diagram", async () => {
    await mount({ content: "", mode: "file" });
    expect(modeler.createDiagram).toHaveBeenCalled();
    expect(modeler.importXML).not.toHaveBeenCalled();
  });

  it("shows an import error with InlineError instead of swallowing it", async () => {
    await mount({ content: "<broken/>", mode: "file" });
    const alert = host.querySelector(".ui-inline-error");
    expect(alert?.getAttribute("role")).toBe("alert");
    expect(alert?.textContent).toContain("This diagram could not be opened");
    expect(alert?.textContent).toContain("unparsable content");
  });

  it("shows an error when an external change cannot be imported", async () => {
    await mount({ content: "<a/>", mode: "file" });
    await hostMessage({
      type: MessageType.MODELER_DOCUMENT_UPDATE,
      format: "bpmn",
      content: "<broken/>",
    });
    expect(host.querySelector(".ui-inline-error")?.textContent).toContain(
      "The file changed but could not be shown",
    );
  });

  it("block mode: Apply to note posts the XML and SVG", async () => {
    await mount({ content: "<a/>", mode: "block" });
    const apply = host.querySelector<HTMLButtonElement>(
      '[data-slot="actions"] .ui-button-primary',
    );
    expect(apply?.textContent).toContain("Apply to note");
    await act(async () => apply?.click());
    await flush();
    expect(posted).toContainEqual({
      type: MessageType.MODELER_PANEL_SAVE,
      format: "bpmn",
      requestId: "r1",
      content: "<a/>",
      svg: "<svg/>",
    });
  });

  it("block mode: an apply failure is shown with Retry", async () => {
    await mount({ content: "<a/>", mode: "block" });
    modeler.saveSVG.mockRejectedValueOnce(new Error("export failed"));
    const apply = host.querySelector<HTMLButtonElement>(
      '[data-slot="actions"] .ui-button-primary',
    );
    await act(async () => apply?.click());
    await flush();
    const alert = host.querySelector(".ui-inline-error");
    expect(alert?.textContent).toContain(
      "The diagram could not be applied to the note",
    );
    expect(alert?.textContent).toContain("export failed");
    expect(alert?.textContent).toContain("Retry");
    expect(posted.some((m) => m.type === MessageType.MODELER_PANEL_SAVE)).toBe(
      false,
    );
  });

  it("block mode: a host apply error stays visible as an alert", async () => {
    await mount({ content: "<a/>", mode: "block" });
    await hostMessage({
      type: MessageType.MODELER_PANEL_SAVE_RESULT,
      format: "bpmn",
      requestId: "r1",
      ok: false,
      error: "The note rejected the change. Nothing was saved.",
    });
    const alert = host.querySelector(".ui-inline-error");
    expect(alert?.getAttribute("role")).toBe("alert");
    expect(alert?.textContent).toContain(
      "The diagram could not be applied to the note",
    );
    expect(alert?.textContent).toContain(
      "The note rejected the change. Nothing was saved.",
    );
    expect(alert?.textContent).toContain("Your edits are still open here");
  });

  it("block mode: messages for file mode are ignored", async () => {
    await mount({ content: "<a/>", mode: "block" });
    await hostMessage({
      type: MessageType.MODELER_DOCUMENT_UPDATE,
      format: "bpmn",
      content: "<b/>",
    });
    expect(modeler.importXML).toHaveBeenCalledTimes(1);
  });

  async function openContextMenuAt(
    target: Element,
    init: MouseEventInit = {},
  ): Promise<MouseEvent> {
    const event = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: 20,
      clientY: 30,
      ...init,
    });
    await act(async () => {
      target.dispatchEvent(event);
    });
    await flush();
    return event;
  }

  function menuText(label: string): HTMLElement {
    const found = Array.from(
      document.body.querySelectorAll<HTMLElement>(".ui-menu-text"),
    ).find((el) => el.textContent === label);
    if (!found) throw new Error(`missing menu item ${label}`);
    return found;
  }

  function clickMenuItem(label: string): Promise<void> {
    const button = menuText(label).closest("button");
    return act(async () => {
      button?.click();
    });
  }

  async function mountMenuFixture(
    options: {
      selected?: Array<Record<string, unknown> & { id: string }>;
    } = {},
  ) {
    await mount({ content: "<a/>", mode: "file" });
    const task = {
      id: "Task_1",
      type: "bpmn:Task",
      x: 0,
      y: 0,
      width: 100,
      height: 80,
      businessObject: {
        $type: "bpmn:Task",
        name: "Review",
        $instanceOf: (type: string) =>
          [
            "bpmn:Task",
            "bpmn:Activity",
            "bpmn:FlowNode",
            "bpmn:FlowElement",
            "bpmn:InteractionNode",
          ].includes(type),
      },
    };
    const task2 = {
      ...task,
      id: "Task_2",
      x: 300,
      businessObject: { ...task.businessObject },
    };
    const rootElement = { id: "Process_1", type: "bpmn:Process" };
    modeler.elements.set("Task_1", task);
    modeler.elements.set("Task_2", task2);
    modeler.selected = options.selected ?? [];
    modeler.extraServices = {
      canvas: {
        ...modeler.canvas,
        zoom: jest.fn(),
        viewbox: () => ({ x: 0, y: 0, width: 100, height: 100, scale: 1 }),
        getRootElement: () => rootElement,
        focus: jest.fn(),
      },
      editorActions: { trigger: jest.fn() },
      rules: {
        allowed: jest.fn(
          (action: string, context?: { elements?: unknown[] }) => {
            if (action === "elements.delete") {
              return context?.elements ?? true;
            }
            return true;
          },
        ),
      },
      commandStack: {
        canUndo: () => true,
        canRedo: () => true,
        execute: jest.fn(),
      },
      gridSnapping: { isActive: () => true, toggleActive: jest.fn() },
      clipboard: { isEmpty: () => true, get: () => undefined },
      popupMenu: { isEmpty: () => false, open: jest.fn() },
      elementFactory: {
        createShape: jest.fn((attrs: { type: string }) => ({
          id: `new_${attrs.type}`,
          ...attrs,
        })),
      },
      autoPlace: { append: jest.fn() },
      bpmnReplace: { replaceElement: jest.fn() },
      modeling: {
        updateProperties: jest.fn(),
        updateModdleProperties: jest.fn(),
        moveElements: jest.fn(),
        resizeShape: jest.fn(),
        removeElements: jest.fn(),
        toggleCollapse: jest.fn(),
        addLane: jest.fn(),
        splitLane: jest.fn(),
      },
      moddle: {
        create: jest.fn((type: string, attrs?: Record<string, unknown>) => ({
          $type: type,
          ...(attrs ?? {}),
        })),
      },
    };
    const canvas = host.querySelector("#bpmn-canvas");
    if (!canvas) throw new Error("missing canvas");
    for (const id of ["Task_1", "Task_2"]) {
      const node = document.createElement("div");
      node.className = "djs-element";
      node.dataset.elementId = id;
      const visual = document.createElement("div");
      visual.className = "djs-visual";
      node.append(visual);
      canvas.append(node);
    }
    return { task, task2, canvas, rootElement };
  }

  it("right-click opens a Flow menu, selects the target and suppresses only the canvas menu", async () => {
    const { task, canvas } = await mountMenuFixture();
    const node = canvas.querySelector<HTMLElement>(
      '.djs-element[data-element-id="Task_1"] .djs-visual',
    );
    const event = await openContextMenuAt(node as Element);
    expect(event.defaultPrevented).toBe(true);
    expect(
      document.body.querySelector('.ui-menu[aria-label="Task actions"]'),
    ).not.toBeNull();
    expect(modeler.selected).toEqual([task]);
    expect(menuText("Cut")).toBeTruthy();
    expect(menuText("Size…")).toBeTruthy();
    expect(menuText("Delete")).toBeTruthy();

    const input = document.createElement("input");
    canvas.append(input);
    const inputEvent = await openContextMenuAt(input);
    expect(inputEvent.defaultPrevented).toBe(false);
    const editing = document.createElement("div");
    editing.className = "djs-direct-editing-content";
    editing.setAttribute("contenteditable", "true");
    canvas.append(editing);
    const editEvent = await openContextMenuAt(editing);
    expect(editEvent.defaultPrevented).toBe(false);

    await act(async () => {
      document.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    expect(document.body.querySelector(".ui-menu")).toBeNull();
  });

  it("resolves labels to their owner and keeps a multi-selection", async () => {
    const { task, task2, canvas } = await mountMenuFixture();
    modeler.elements.set("Label_1", {
      id: "Label_1",
      type: "label",
      labelTarget: task,
    });
    const labelNode = document.createElement("div");
    labelNode.className = "djs-element";
    labelNode.dataset.elementId = "Label_1";
    canvas.append(labelNode);
    await openContextMenuAt(labelNode);
    expect(modeler.selected).toEqual([task]);
    expect(
      document.body.querySelector('.ui-menu[aria-label="Task actions"]'),
    ).not.toBeNull();
    document.body
      .querySelector<HTMLElement>(".ui-menu")
      ?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    await act(async () => {
      document.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
          cancelable: true,
        }),
      );
    });

    modeler.selected = [task, task2];
    const selectSpy = jest.spyOn(modeler.selection, "select");
    const node = canvas.querySelector<HTMLElement>(
      '.djs-element[data-element-id="Task_1"] .djs-visual',
    );
    await openContextMenuAt(node as Element);
    expect(
      document.body.querySelector('.ui-menu[aria-label="Selection actions"]'),
    ).not.toBeNull();
    expect(modeler.selected).toEqual([task, task2]);
    expect(selectSpy).not.toHaveBeenCalled();
    expect(menuText("Delete selection")).toBeTruthy();
  });

  it("runs menu actions and reuses the toolbar Size and Link popovers", async () => {
    const { canvas } = await mountMenuFixture();
    const node = canvas.querySelector<HTMLElement>(
      '.djs-element[data-element-id="Task_1"] .djs-visual',
    );
    await openContextMenuAt(node as Element);
    await clickMenuItem("Cut");
    expect(
      (modeler.extraServices.editorActions as { trigger: jest.Mock }).trigger,
    ).toHaveBeenCalledWith("cut");

    await openContextMenuAt(node as Element);
    await clickMenuItem("Size…");
    expect(
      host.querySelector('.ui-popover[aria-label="Element size"]'),
    ).not.toBeNull();

    await openContextMenuAt(node as Element);
    await clickMenuItem("Link");
    await clickMenuItem("Edit link…");
    expect(
      host.querySelector('.ui-popover[aria-label="Element link"]'),
    ).not.toBeNull();
  });

  it("closes an open context menu when the file changes outside", async () => {
    const { canvas } = await mountMenuFixture();
    const node = canvas.querySelector<HTMLElement>(
      '.djs-element[data-element-id="Task_1"] .djs-visual',
    );
    await openContextMenuAt(node as Element);
    expect(document.body.querySelector(".ui-menu")).not.toBeNull();
    await hostMessage({
      type: MessageType.MODELER_DOCUMENT_UPDATE,
      format: "bpmn",
      content: "<b/>",
    });
    expect(document.body.querySelector(".ui-menu")).toBeNull();
  });

  it("toolbar enables selection actions and applies a color preset through bpmn-js", async () => {
    document.documentElement.style.setProperty(
      "--bpmn-color-blue-fill",
      "#DBEAFE",
    );
    document.documentElement.style.setProperty(
      "--bpmn-color-blue-stroke",
      "#1D4ED8",
    );
    const trigger = jest.fn();
    await mount({ content: "<a/>", mode: "file" });
    modeler.extraServices = {
      editorActions: { trigger },
      rules: {
        allowed: (_action: string, context?: Record<string, unknown>) =>
          Array.isArray(context?.elements) && context.elements.length >= 2,
      },
      commandStack: {
        canUndo: () => false,
        canRedo: () => false,
        execute: jest.fn(),
      },
    };
    const task = {
      id: "Task_1",
      type: "bpmn:Task",
      x: 0,
      y: 0,
      width: 100,
      height: 80,
      businessObject: {
        $type: "bpmn:Task",
        $instanceOf: (type: string) => type === "bpmn:Task",
      },
    };
    modeler.elements.set("Task_1", task);
    modeler.selected = [task];
    await act(async () => modeler.emit("selection.changed"));
    await flush();

    const toolbarButtons = Array.from(
      host.querySelectorAll<HTMLButtonElement>(".bpmn-toolbar button"),
    );
    const colorButton = toolbarButtons.find(
      (button) => button.textContent?.trim() === "Color",
    );
    const alignButton = toolbarButtons.find(
      (button) => button.getAttribute("aria-label") === "Align left",
    );
    expect(colorButton?.disabled).toBe(false);
    expect(alignButton?.disabled).toBe(true);

    await act(async () => colorButton?.click());
    await flush();
    const blue = host.querySelector<HTMLButtonElement>(
      '.ui-popover button[aria-label="Blue"]',
    );
    expect(blue).not.toBeNull();
    await act(async () => blue?.click());
    expect(trigger).toHaveBeenCalledWith("setColor", {
      fill: "#DBEAFE",
      stroke: "#1D4ED8",
    });
  });
});

describe("off-screen preview", () => {
  afterEach(() => {
    delete window.flowBpmnPreview;
    resetBpmnPreviewLoader();
    document.head.innerHTML = "";
    document.body.innerHTML = "";
  });

  it("renders in a hidden container that is removed afterwards", async () => {
    let seen: HTMLElement | null = null;
    const destroy = jest.fn();
    const svg = await renderBpmnSvgOffscreen("<x/>", async (container) => {
      seen = container;
      expect(document.body.contains(container)).toBe(true);
      return {
        importXML: async () => undefined,
        saveSVG: async () => ({ svg: "<svg>ok</svg>" }),
        destroy,
      };
    });
    expect(svg).toBe("<svg>ok</svg>");
    expect(seen).not.toBeNull();
    expect(seen!.getAttribute("style")).toBe(OFFSCREEN_HOST_STYLE);
    expect(seen!.getAttribute("aria-hidden")).toBe("true");
    expect(document.body.contains(seen)).toBe(false);
    expect(destroy).toHaveBeenCalled();
  });

  it("cleans up when the XML cannot be rendered", async () => {
    const destroy = jest.fn();
    await expect(
      renderBpmnSvgOffscreen("<x/>", async () => ({
        importXML: async () => {
          throw new Error("no diagram");
        },
        saveSVG: async () => ({ svg: "" }),
        destroy,
      })),
    ).rejects.toThrow("no diagram");
    expect(destroy).toHaveBeenCalled();
    expect(document.querySelector(".bpmn-offscreen-render")).toBeNull();
  });

  it("posts MODELER_PANEL_PREVIEW with the SVG rendered in this webview", async () => {
    window.flowBpmnPreview = { renderSvg: async () => "<svg/>" };
    const post = jest.fn();
    await handleBpmnRenderPreview(
      { requestId: "p1", content: "<x/>", scriptUri: "bundle.js" },
      post,
    );
    expect(post).toHaveBeenCalledWith({
      type: MessageType.MODELER_PANEL_PREVIEW,
      format: "bpmn",
      requestId: "p1",
      svg: "<svg/>",
    });
  });

  it("reports a render failure instead of hanging", async () => {
    window.flowBpmnPreview = {
      renderSvg: async () => {
        throw new Error("bad xml");
      },
    };
    const post = jest.fn();
    await handleBpmnRenderPreview(
      { requestId: "p1", content: "<x/>", scriptUri: "bundle.js" },
      post,
    );
    expect(post).toHaveBeenCalledWith({
      type: MessageType.MODELER_PANEL_PREVIEW,
      format: "bpmn",
      requestId: "p1",
      svg: "",
      error: "bad xml",
    });
  });

  it("loads the bundle once with the page's CSP nonce", async () => {
    const existing = document.createElement("script");
    existing.nonce = "abc123";
    document.head.appendChild(existing);

    const pending = loadBpmnPreviewApi("dist/bpmn-panel.js");
    const again = loadBpmnPreviewApi("dist/bpmn-panel.js");
    const injected = document.head.querySelectorAll<HTMLScriptElement>(
      'script[src="dist/bpmn-panel.js"]',
    );
    expect(injected).toHaveLength(1);
    expect(injected[0].nonce).toBe("abc123");

    const api = { renderSvg: async () => "" };
    window.flowBpmnPreview = api;
    injected[0].onload?.(new Event("load"));
    await expect(pending).resolves.toBe(api);
    await expect(again).resolves.toBe(api);
  });
});
