/**
 * DMN adapter over dmn-js's Manager (spec 198). The shared modeler seam
 * expects one modeler object with import/save/events; dmn-js exposes a
 * manager with per-view viewers (DRD, decision tables, expressions), so this
 * wrapper binds the active viewer's event bus and services to that contract.
 */
import type { ModelerLike } from "../core/modelerPanelSync";
import { DMN_STUB } from "../extensions/dmn";
import { renderDmnSvgOffscreen } from "./offscreenPreview";
import type {
  DmnCanvasLike,
  DmnEditorActionsLike,
  DmnElementLike,
  DmnElementRegistryLike,
  DmnEventBusLike,
  DmnManagerLike,
  DmnSelectionLike,
  DmnViewInfo,
  DmnViewerLike,
} from "./dmnTypes";

const MANAGER_EVENTS = new Set([
  "views.changed",
  "import.parse.start",
  "import.parse.complete",
  "import.render.start",
  "import.render.complete",
  "import.done",
  "saveXML.start",
  "saveXML.serialized",
  "saveXML.done",
]);

const NOOP_CANVAS: DmnCanvasLike = {
  zoom: () => undefined,
  viewbox: (box) =>
    box ?? {
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      scale: 1,
    },
};

const NOOP_SELECTION: DmnSelectionLike = {
  get: () => [],
  select: () => undefined,
};

const NOOP_REGISTRY: DmnElementRegistryLike = {
  get: () => undefined,
};

export interface DmnModelerLike extends ModelerLike {
  getViews(): DmnViewInfo[];
  activeView(): DmnViewInfo | undefined;
  openView(id: string): Promise<void>;
  hasDiagram(): boolean;
}

export type CreateDmnModeler = (
  container: HTMLElement,
) => Promise<DmnModelerLike>;

function readService<T>(viewer: DmnViewerLike, name: string): T | undefined {
  try {
    return viewer.get<T>(name) ?? undefined;
  } catch {
    return undefined;
  }
}

function plainView(view: DmnViewInfo): DmnViewInfo {
  return {
    id: view.id,
    name: view.name,
    type: view.type,
    element: view.element,
  };
}

export function createDmnModelerAdapter(
  manager: DmnManagerLike,
): DmnModelerLike {
  const listeners = new Map<string, Set<() => void>>();
  const viewerHandlers = new Map<string, () => void>();
  let boundBus: DmnEventBusLike | undefined;

  const fire = (event: string): void => {
    for (const callback of [...(listeners.get(event) ?? [])]) callback();
  };

  const unbindViewerEvent = (event: string): void => {
    const handler = viewerHandlers.get(event);
    if (!handler) return;
    boundBus?.off(event, handler);
    viewerHandlers.delete(event);
  };

  const bindViewerEvent = (event: string): void => {
    if (viewerHandlers.has(event)) return;
    const viewer = manager.getActiveViewer();
    const bus = viewer
      ? readService<DmnEventBusLike>(viewer, "eventBus")
      : undefined;
    if (!bus) return;
    boundBus = bus;
    const handler = () => fire(event);
    viewerHandlers.set(event, handler);
    bus.on(event, handler);
  };

  const bindActiveViewerEvents = (): void => {
    for (const event of [...viewerHandlers.keys()]) unbindViewerEvent(event);
    boundBus = undefined;
    for (const [event, set] of listeners) {
      if (set.size > 0 && !MANAGER_EVENTS.has(event)) bindViewerEvent(event);
    }
  };

  const onViewsChanged = (): void => bindActiveViewerEvents();
  manager.on("views.changed", onViewsChanged);

  const adapter: DmnModelerLike = {
    async importXML(xml: string): Promise<unknown> {
      const result = await manager.importXML(xml);
      bindActiveViewerEvents();
      return result;
    },

    async createDiagram(): Promise<unknown> {
      const result = await manager.importXML(DMN_STUB);
      bindActiveViewerEvents();
      return result;
    },

    saveXML(options?: { format?: boolean }): Promise<{ xml?: string }> {
      return manager.saveXML(options);
    },

    async saveSVG(): Promise<{ svg: string }> {
      const viewer = manager.getActiveViewer() as DmnViewerLike | undefined;
      if (viewer?.saveSVG) return viewer.saveSVG();
      const { xml } = await manager.saveXML({ format: true });
      if (!xml) throw new Error("The decision model could not be saved.");
      // A model with no DRD (decision table or expression only) still saves;
      // it simply has no SVG preview asset.
      if (!manager.getViews().some((view) => view.type === "drd")) {
        return { svg: "" };
      }
      return { svg: await renderDmnSvgOffscreen(xml) };
    },

    get<T>(service: string): T {
      const activeView = manager.getActiveView();
      const viewer = manager.getActiveViewer();
      if (viewer) {
        // table-js and expression views use a different selection service
        // contract (single cell, not diagram-js's element array); only the DRD
        // viewer speaks the shared ModelerLike selection contract.
        if (service === "selection" && activeView?.type !== "drd") {
          return NOOP_SELECTION as unknown as T;
        }
        const value = readService<T>(viewer, service);
        if (value !== undefined) return value;
      }
      if (service === "canvas") return NOOP_CANVAS as unknown as T;
      if (service === "selection") return NOOP_SELECTION as unknown as T;
      if (service === "elementRegistry") return NOOP_REGISTRY as unknown as T;
      return undefined as T;
    },

    on(event: string, callback: () => void): void {
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      set.add(callback);
      if (MANAGER_EVENTS.has(event)) {
        manager.on(event, callback);
      } else {
        bindViewerEvent(event);
      }
    },

    off(event: string, callback: () => void): void {
      const set = listeners.get(event);
      set?.delete(callback);
      if (MANAGER_EVENTS.has(event)) {
        manager.off(event, callback);
      } else if (!set || set.size === 0) {
        unbindViewerEvent(event);
      }
    },

    getViews(): DmnViewInfo[] {
      return manager.getViews().map(plainView);
    },

    activeView(): DmnViewInfo | undefined {
      const view = manager.getActiveView();
      return view ? plainView(view) : undefined;
    },

    async openView(id: string): Promise<void> {
      const view = manager.getViews().find((entry) => entry.id === id);
      if (!view) return;
      await manager.open(view);
      bindActiveViewerEvents();
    },

    hasDiagram(): boolean {
      return manager.getActiveView()?.type === "drd";
    },

    destroy(): void {
      for (const event of [...viewerHandlers.keys()]) unbindViewerEvent(event);
      manager.off("views.changed", onViewsChanged);
      listeners.clear();
      manager.destroy();
    },
  };

  return adapter;
}

export const createDmnModeler: CreateDmnModeler = async (container) => {
  const Modeler = (await import("dmn-js/lib/Modeler")).default;
  const manager = new Modeler({ container }) as unknown as DmnManagerLike;
  return createDmnModelerAdapter(manager);
};

/** dmn-js editor actions over the active viewer (undo/redo/find). */
export function triggerDmnAction(
  modeler: ModelerLike,
  action: string,
  options?: Record<string, unknown>,
): void {
  const actions = modeler.get<DmnEditorActionsLike | undefined>(
    "editorActions",
  );
  actions?.trigger(action, options);
}

/** The active viewer's command stack, or undefined in expression views. */
export function dmnCommandStack(
  modeler: ModelerLike,
): { canUndo(): boolean; canRedo(): boolean } | undefined {
  return modeler.get<{ canUndo(): boolean; canRedo(): boolean } | undefined>(
    "commandStack",
  );
}

/** Selected DRD elements; empty when the active view is not the DRD. */
export function dmnSelection(modeler: ModelerLike): DmnElementLike[] {
  try {
    const value: unknown = modeler.get<DmnSelectionLike>("selection").get();
    return Array.isArray(value) ? (value as DmnElementLike[]) : [];
  } catch {
    return [];
  }
}
