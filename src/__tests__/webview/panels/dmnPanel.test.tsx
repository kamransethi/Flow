/** @jest-environment jsdom */

/**
 * DMN panel (spec 198): the dmn-js adapter on the shared modeler seam.
 *  - file mode reports edits for VS Code's dirty state; block mode has
 *    Cancel / Apply to note;
 *  - import and apply errors show InlineError with Retry;
 *  - undo/redo, view tabs, zoom/fit and search drive dmn-js services;
 *  - the off-screen DRD preview relay publishes and posts format "dmn".
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MessageType } from "../../../shared/messageTypes";
import { DmnApp } from "../../../webview/dmn-panel/DmnApp";
import {
  createDmnModelerAdapter,
  type DmnModelerLike,
} from "../../../webview/dmn-panel/dmnModeler";
import { importInPlace } from "../../../webview/core/modelerPanelSync";
import {
  EMPTY_DMN_TOOLBAR_STATE,
  actionFit,
  actionOpenView,
  actionRedo,
  actionSearch,
  actionUndo,
  actionZoomReset,
  actionZoomStep,
  dmnViewLabel,
  readDmnToolbarState,
} from "../../../webview/dmn-panel/dmnEditorControls";
import {
  OFFSCREEN_HOST_STYLE,
  renderDmnSvgOffscreen,
} from "../../../webview/dmn-panel/offscreenPreview";
import {
  handleDmnRenderPreview,
  loadDmnPreviewApi,
  resetDmnPreviewLoader,
} from "../../../webview/dmn-panel/previewLoader";
import type {
  DmnManagerLike,
  DmnViewerLike,
  DmnViewInfo,
} from "../../../webview/dmn-panel/dmnTypes";

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const VIEWS: DmnViewInfo[] = [
  { id: "Definitions_1", type: "drd", name: "DRD", element: {} },
  { id: "Decision_1", type: "decisionTable", name: "Discount", element: {} },
];

class FakeViewer implements DmnViewerLike {
  bus = new Set<() => void>();
  services: Record<string, unknown> = {};
  svg = "<svg>drd</svg>";
  get<T>(name: string): T {
    if (name === "eventBus") {
      return {
        on: (event: string, cb: () => void) => {
          if (event === "commandStack.changed") this.bus.add(cb);
        },
        off: (event: string, cb: () => void) => {
          if (event === "commandStack.changed") this.bus.delete(cb);
        },
      } as unknown as T;
    }
    return this.services[name] as T;
  }
  async saveSVG(): Promise<{ svg: string }> {
    return { svg: this.svg };
  }
  emitChanged(): void {
    for (const cb of [...this.bus]) cb();
  }
}

class FakeManager implements DmnManagerLike {
  views: DmnViewInfo[] = VIEWS.map((view) => ({ ...view }));
  active: DmnViewInfo | undefined = this.views[0];
  viewers: Record<string, DmnViewerLike> = {
    drd: new FakeViewer(),
    decisionTable: new FakeViewer(),
  };
  listeners = new Map<string, Set<(event?: unknown) => void>>();
  xml = "";
  destroyed = false;
  importXML = jest.fn(async (xml: string) => {
    if (xml.includes("broken")) throw new Error("unparsable content");
    this.xml = xml;
    this.active = this.views[0];
    this.onViewsChanged();
    return { warnings: [] };
  });
  saveXML = jest.fn(async () => ({ xml: this.xml }));
  destroy = jest.fn(() => {
    this.destroyed = true;
  });
  getActiveViewer(): DmnViewerLike | undefined {
    return this.active ? this.viewers[this.active.type] : undefined;
  }
  getActiveView(): DmnViewInfo | undefined {
    return this.active;
  }
  getViews(): DmnViewInfo[] {
    return this.views;
  }
  async open(view: DmnViewInfo): Promise<unknown> {
    this.active = view;
    return undefined;
  }
  on(event: string, callback: (event?: unknown) => void): void {
    let set = this.listeners.get(event);
    if (!set) set = new Set();
    set.add(callback);
    this.listeners.set(event, set);
  }
  off(event: string, callback: (event?: unknown) => void): void {
    this.listeners.get(event)?.delete(callback);
  }
  emit(event: string): void {
    for (const cb of [...(this.listeners.get(event) ?? [])]) cb();
  }
  onViewsChanged(): void {
    this.emit("views.changed");
  }
}

const flush = () => act(async () => new Promise((r) => setTimeout(r, 0)));

describe("createDmnModelerAdapter", () => {
  it("imports, saves and binds commandStack.changed to the active viewer", async () => {
    const manager = new FakeManager();
    const adapter = createDmnModelerAdapter(manager);
    const changed = jest.fn();
    adapter.on("commandStack.changed", changed);
    const viewer = manager.viewers.drd as FakeViewer;

    await adapter.importXML("<dmn/>");
    expect(manager.importXML).toHaveBeenCalledWith("<dmn/>");
    viewer.emitChanged();
    expect(changed).toHaveBeenCalledTimes(1);

    await adapter.openView("Decision_1");
    expect(adapter.hasDiagram()).toBe(false);
    expect(adapter.activeView()?.type).toBe("decisionTable");
    viewer.emitChanged();
    expect(changed).toHaveBeenCalledTimes(1);
    (manager.viewers.decisionTable as FakeViewer).emitChanged();
    expect(changed).toHaveBeenCalledTimes(2);

    adapter.off?.("commandStack.changed", changed);
    (manager.viewers.decisionTable as FakeViewer).emitChanged();
    expect(changed).toHaveBeenCalledTimes(2);

    expect(await adapter.saveXML({ format: true })).toEqual({ xml: "<dmn/>" });
    expect(await adapter.saveSVG()).toEqual({ svg: "<svg>drd</svg>" });
    adapter.destroy();
    expect(manager.destroy).toHaveBeenCalled();
  });

  it("starts an empty document from the DMN stub", async () => {
    const manager = new FakeManager();
    const adapter = createDmnModelerAdapter(manager);
    await adapter.createDiagram?.();
    expect(manager.importXML).toHaveBeenCalledWith(
      expect.stringContaining("definitions"),
    );
  });

  it("saves a decision-table-only model without an SVG preview", async () => {
    const manager = new FakeManager();
    manager.views = [VIEWS[1]];
    manager.active = VIEWS[1];
    manager.xml = "<definitions/>";
    Object.defineProperty(manager.viewers.decisionTable, "saveSVG", {
      value: undefined,
    });
    const adapter = createDmnModelerAdapter(manager);
    expect(await adapter.saveSVG()).toEqual({ svg: "" });
  });

  it("maps decision-table selection to the array contract for external updates", async () => {
    const manager = new FakeManager();
    manager.views = [VIEWS[0], VIEWS[1]];
    manager.active = VIEWS[1];
    manager.xml = "<table/>";
    const table = manager.viewers.decisionTable as FakeViewer;
    const select = jest.fn();
    table.services.selection = {
      get: () => ({ cell: { id: "cell-1" } }),
      select,
    };
    const adapter = createDmnModelerAdapter(manager);
    const selection = adapter.get<{
      get(): unknown;
      select(els: unknown[]): void;
    }>("selection");
    expect(selection.get()).toEqual([]);
    selection.select([]);
    expect(select).not.toHaveBeenCalled();

    await importInPlace(adapter, "<table-2/>");
    expect(manager.importXML).toHaveBeenLastCalledWith("<table-2/>");
  });

  it("rejects Apply when an offscreen DRD render fails instead of hiding it", async () => {
    const manager = new FakeManager();
    manager.active = VIEWS[1];
    manager.xml = "<definitions>";
    Object.defineProperty(manager.viewers.decisionTable, "saveSVG", {
      value: undefined,
    });
    const adapter = createDmnModelerAdapter(manager);
    await expect(adapter.saveSVG()).rejects.toThrow();
  });

  it("returns safe no-op services when the active view has none", async () => {
    const manager = new FakeManager();
    manager.active = VIEWS[1];
    const adapter = createDmnModelerAdapter(manager);
    const canvas = adapter.get<{
      zoom(level?: number): unknown;
      viewbox(): { scale?: number };
    }>("canvas");
    expect(canvas.zoom(2)).toBeUndefined();
    expect(canvas.viewbox().scale).toBe(1);
    expect(
      adapter.get<{ get(id: string): unknown }>("elementRegistry").get("x"),
    ).toBe(undefined);
  });
});

describe("dmnEditorControls", () => {
  interface FakeControlsModeler extends DmnModelerLike {
    trigger: jest.Mock;
    canvas: {
      zoom: jest.Mock;
      viewbox: () => {
        x: number;
        y: number;
        width: number;
        height: number;
        scale: number;
      };
    };
    opened: string[];
  }

  function fakeModeler(): FakeControlsModeler {
    const trigger = jest.fn();
    const zoom = jest.fn();
    const opened: string[] = [];
    const canvas = {
      zoom,
      viewbox: () => ({ x: 0, y: 0, width: 100, height: 100, scale: 1.5 }),
    };
    return {
      trigger,
      canvas,
      opened,
      importXML: async () => undefined,
      saveXML: async () => ({ xml: "" }),
      saveSVG: async () => ({ svg: "" }),
      get: <T,>(name: string): T => {
        if (name === "editorActions") return { trigger } as unknown as T;
        if (name === "commandStack")
          return {
            canUndo: () => true,
            canRedo: () => false,
          } as unknown as T;
        return canvas as unknown as T;
      },
      on: () => undefined,
      off: () => undefined,
      destroy: () => undefined,
      getViews: () => VIEWS,
      activeView: () => VIEWS[0],
      openView: async (id: string) => {
        opened.push(id);
      },
      hasDiagram: () => true,
    };
  }

  it("reads undo/redo, zoom and views; null gives empty state", () => {
    expect(readDmnToolbarState(null)).toBe(EMPTY_DMN_TOOLBAR_STATE);
    const modeler = fakeModeler();
    expect(readDmnToolbarState(modeler)).toMatchObject({
      ready: true,
      canUndo: true,
      canRedo: false,
      zoomPercent: 150,
      hasDiagram: true,
      activeViewId: "Definitions_1",
    });
  });

  it("labels DRD as Diagram and disambiguates repeated decision tables", () => {
    expect(dmnViewLabel(VIEWS[0], VIEWS)).toBe("Diagram");
    expect(dmnViewLabel(VIEWS[1], VIEWS)).toBe("Decision table");
    const twoTables: DmnViewInfo[] = [
      VIEWS[1],
      { id: "Decision_2", type: "decisionTable", name: "Tax", element: {} },
    ];
    expect(dmnViewLabel(twoTables[0], twoTables)).toBe(
      "Decision table: Discount",
    );
  });

  it("drives dmn-js editor actions, canvas zoom and view opening", () => {
    const modeler = fakeModeler();
    actionUndo(modeler);
    actionRedo(modeler);
    actionSearch(modeler);
    expect(modeler.trigger.mock.calls).toEqual([
      ["undo", undefined],
      ["redo", undefined],
      ["find", undefined],
    ]);
    actionZoomStep(modeler, 1);
    actionZoomStep(modeler, -1);
    actionZoomReset(modeler);
    actionFit(modeler);
    expect(modeler.canvas.zoom.mock.calls).toEqual([
      [1.875],
      [1.2],
      [1],
      ["fit-viewport"],
    ]);
    actionOpenView(modeler, "Decision_1");
    expect(modeler.opened).toEqual(["Decision_1"]);
  });
});

describe("DmnApp", () => {
  let host: HTMLDivElement;
  let root: Root;
  let modeler: FakeDmnModeler;
  const posted: Array<Record<string, unknown>> = [];
  const post = (m: unknown) => posted.push(m as Record<string, unknown>);
  const createModeler = async () => {
    modeler = new FakeDmnModeler();
    return modeler;
  };

  beforeEach(() => {
    posted.length = 0;
    FakeDmnModeler.created = 0;
    document.title = "";
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
  });

  async function mount(props: { content: string; mode: "file" | "block" }) {
    await act(async () => {
      root.render(
        <DmnApp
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

  it("file mode: an edit posts MODELER_DOCUMENT_CHANGED with format dmn", async () => {
    await mount({ content: "<dmn/>", mode: "file" });
    modeler.xml = "<edited/>";
    await act(async () => modeler.emit("commandStack.changed"));
    await flush();
    expect(posted).toContainEqual({
      type: MessageType.MODELER_DOCUMENT_CHANGED,
      format: "dmn",
      content: "<edited/>",
    });
  });

  it("file mode: the host echo of our own edit is ignored; external changes import in place", async () => {
    await mount({ content: "<dmn/>", mode: "file" });
    modeler.xml = "<mine/>";
    await act(async () => modeler.emit("commandStack.changed"));
    await flush();
    const imports = modeler.importXML.mock.calls.length;
    await hostMessage({
      type: MessageType.MODELER_DOCUMENT_UPDATE,
      format: "dmn",
      content: "<mine/>",
    });
    expect(modeler.importXML.mock.calls.length).toBe(imports);

    await hostMessage({
      type: MessageType.MODELER_DOCUMENT_UPDATE,
      format: "dmn",
      content: "<theirs/>",
    });
    expect(modeler.importXML).toHaveBeenLastCalledWith("<theirs/>");
  });

  it("an empty file starts a new DMN diagram", async () => {
    await mount({ content: "", mode: "file" });
    expect(modeler.createDiagram).toHaveBeenCalled();
  });

  it("shows an import error with InlineError and Retry instead of swallowing it", async () => {
    await mount({ content: "<broken/>", mode: "file" });
    const alert = host.querySelector(".ui-inline-error");
    expect(alert?.getAttribute("role")).toBe("alert");
    expect(alert?.textContent).toContain("This diagram could not be opened");
    expect(alert?.textContent).toContain("unparsable content");
    const retryButton = () =>
      Array.from(
        host.querySelectorAll<HTMLButtonElement>(
          ".ui-inline-error-actions button",
        ),
      ).find((button) => button.textContent?.includes("Retry"));
    expect(retryButton()).toBeDefined();

    await act(async () => retryButton()?.click());
    await flush();
    expect(modeler.importXML).toHaveBeenCalledTimes(2);
    expect(host.querySelector(".ui-inline-error")?.textContent).toContain(
      "unparsable content",
    );
    expect(retryButton()).toBeDefined();

    modeler.importXML.mockImplementationOnce(async () => undefined);
    await act(async () => retryButton()?.click());
    await flush();
    expect(modeler.importXML).toHaveBeenCalledTimes(3);
    expect(host.querySelector(".ui-inline-error")).toBeNull();
  });

  it("block mode: Apply to note posts the DMN content and DRD SVG", async () => {
    await mount({ content: "<dmn/>", mode: "block" });
    const apply = host.querySelector<HTMLButtonElement>(
      '[data-slot="actions"] .ui-button-primary',
    );
    expect(apply?.textContent).toContain("Apply to note");
    await act(async () => apply?.click());
    await flush();
    expect(posted).toContainEqual({
      type: MessageType.MODELER_PANEL_SAVE,
      format: "dmn",
      requestId: "r1",
      content: "<dmn/>",
      svg: "<svg>drd</svg>",
    });
  });

  it("block mode: an apply failure is shown with Retry", async () => {
    await mount({ content: "<dmn/>", mode: "block" });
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
  });

  it("renders view tabs, undo and shared zoom controls", async () => {
    await mount({ content: "<dmn/>", mode: "file" });
    const tabs = Array.from(host.querySelectorAll('[role="tab"]'));
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Diagram",
      "Decision table",
    ]);
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");

    await act(async () => (tabs[1] as HTMLButtonElement).click());
    expect(modeler.opened).toContain("Decision_1");

    const undo = host.querySelector<HTMLButtonElement>('[aria-label^="Undo"]');
    expect(undo?.disabled).toBe(false);
    await act(async () => undo?.click());
    expect(modeler.editorActions.trigger).toHaveBeenCalledWith(
      "undo",
      undefined,
    );

    const zoomIn = host.querySelector<HTMLButtonElement>(
      '[aria-label="Zoom in"]',
    );
    await act(async () => zoomIn?.click());
    expect(modeler.canvas.zoom).toHaveBeenCalled();

    const fit = host.querySelector<HTMLButtonElement>(
      '[data-slot="fit"] button',
    );
    await act(async () => fit?.click());
    expect(modeler.canvas.zoom).toHaveBeenCalledWith("fit-viewport");
  });
});

class FakeDmnModeler implements DmnModelerLike {
  static created = 0;
  xml = "";
  opened: string[] = [];
  active: DmnViewInfo | undefined = VIEWS[0];
  views: DmnViewInfo[] = VIEWS;
  listeners = new Map<string, Array<() => void>>();
  canvas = {
    zoom: jest.fn(),
    viewbox: () => ({ x: 0, y: 0, width: 100, height: 100, scale: 1 }),
  };
  editorActions = { trigger: jest.fn() };
  commandStack = { canUndo: () => true, canRedo: () => false };
  importXML = jest.fn(async (xml: string) => {
    if (xml.includes("broken")) throw new Error("unparsable content");
    this.xml = xml;
  });
  createDiagram = jest.fn(async () => {
    this.xml = "<new-dmn/>";
  });
  saveXML = jest.fn(async () => ({ xml: this.xml }));
  saveSVG = jest.fn(async () => ({ svg: "<svg>drd</svg>" }));
  destroy = jest.fn();
  constructor() {
    FakeDmnModeler.created++;
  }
  get<T>(service: string): T {
    const services: Record<string, unknown> = {
      canvas: this.canvas,
      editorActions: this.editorActions,
      commandStack: this.commandStack,
      selection: { get: () => [], select: () => undefined },
      elementRegistry: { get: () => undefined },
    };
    return services[service] as T;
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
    for (const cb of this.listeners.get(event) ?? []) cb();
  }
  getViews(): DmnViewInfo[] {
    return this.views;
  }
  activeView(): DmnViewInfo | undefined {
    return this.active;
  }
  async openView(id: string): Promise<void> {
    this.opened.push(id);
    this.active = this.views.find((view) => view.id === id) ?? this.active;
    this.emit("views.changed");
  }
  hasDiagram(): boolean {
    return this.active?.type === "drd";
  }
}

describe("DMN off-screen preview", () => {
  afterEach(() => {
    delete window.flowDmnPreview;
    resetDmnPreviewLoader();
    document.head.innerHTML = "";
    document.body.innerHTML = "";
  });

  it("renders in a hidden container that is removed afterwards", async () => {
    let seen: HTMLElement | null = null;
    const destroy = jest.fn();
    const svg = await renderDmnSvgOffscreen("<x/>", async (container) => {
      seen = container;
      expect(document.body.contains(container)).toBe(true);
      return {
        importXML: async () => undefined,
        saveSVG: async () => ({ svg: "<svg>dmn</svg>" }),
        destroy,
      };
    });
    expect(svg).toBe("<svg>dmn</svg>");
    expect(seen!.getAttribute("style")).toBe(OFFSCREEN_HOST_STYLE);
    expect(document.body.contains(seen)).toBe(false);
    expect(destroy).toHaveBeenCalled();
  });

  it("posts MODELER_PANEL_PREVIEW for format dmn and reports failures", async () => {
    window.flowDmnPreview = { renderSvg: async () => "<svg/>" };
    const post = jest.fn();
    await handleDmnRenderPreview(
      { requestId: "p1", content: "<x/>", scriptUri: "bundle.js" },
      post,
    );
    expect(post).toHaveBeenCalledWith({
      type: MessageType.MODELER_PANEL_PREVIEW,
      format: "dmn",
      requestId: "p1",
      svg: "<svg/>",
    });

    window.flowDmnPreview = {
      renderSvg: async () => {
        throw new Error("bad dmn");
      },
    };
    await handleDmnRenderPreview(
      { requestId: "p2", content: "<x/>", scriptUri: "bundle.js" },
      post,
    );
    expect(post).toHaveBeenLastCalledWith({
      type: MessageType.MODELER_PANEL_PREVIEW,
      format: "dmn",
      requestId: "p2",
      svg: "",
      error: "bad dmn",
    });
  });

  it("loads the bundle once with the page's CSP nonce", async () => {
    const existing = document.createElement("script");
    existing.nonce = "abc123";
    document.head.appendChild(existing);

    const pending = loadDmnPreviewApi("dist/dmn-panel.js");
    const again = loadDmnPreviewApi("dist/dmn-panel.js");
    const injected = document.head.querySelectorAll<HTMLScriptElement>(
      'script[src="dist/dmn-panel.js"]',
    );
    expect(injected).toHaveLength(1);
    expect(injected[0].nonce).toBe("abc123");

    const api = { renderSvg: async () => "" };
    window.flowDmnPreview = api;
    injected[0].onload?.(new Event("load"));
    await expect(pending).resolves.toBe(api);
    await expect(again).resolves.toBe(api);
  });
});
