/**
 * Engine-generic modeler document sync and off-screen preview transport
 * (spec 196). A modeler engine (bpmn-js today, DMN/Forms later) supplies the
 * modeler instance; this module handles import/export, change reporting, and
 * the script-loaded derived-preview round trip.
 */
import { MessageType } from "../../shared/messageTypes";
import type { DiagramFormatId } from "../../shared/diagramRegistry.generated";

export interface ModelerViewbox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ModelerElementLike {
  id: string;
}

interface CanvasLike {
  zoom(level?: string | number): unknown;
  viewbox(box?: ModelerViewbox): ModelerViewbox;
}

interface SelectionLike {
  get(): ModelerElementLike[];
  select(elements: ModelerElementLike[]): void;
}

interface ElementRegistryLike {
  get(id: string): ModelerElementLike | undefined;
}

export interface ModelerLike {
  importXML(xml: string): Promise<unknown>;
  createDiagram?(): Promise<unknown>;
  saveXML(options?: { format?: boolean }): Promise<{ xml?: string }>;
  saveSVG(): Promise<{ svg: string }>;
  get<T>(service: string): T;
  on(event: string, callback: () => void): void;
  off?(event: string, callback: () => void): void;
  destroy(): void;
}

export function modelerErrorText(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  return typeof err === "string" && err ? err : "Unknown error";
}

/** First import: an empty file starts a new diagram; then fit it to the view. */
export async function importInitial(
  modeler: ModelerLike,
  xml: string,
): Promise<void> {
  if (!xml.trim() && modeler.createDiagram) {
    await modeler.createDiagram();
  } else {
    await modeler.importXML(xml);
  }
  modeler.get<CanvasLike>("canvas").zoom("fit-viewport");
}

/**
 * Import `xml` into the live modeler, keeping zoom/scroll and the selected
 * elements that still exist.
 */
export async function importInPlace(
  modeler: ModelerLike,
  xml: string,
): Promise<void> {
  const canvas = modeler.get<CanvasLike>("canvas");
  const selection = modeler.get<SelectionLike>("selection");
  const box = canvas.viewbox();
  const selectedIds = selection.get().map((el) => el.id);

  await modeler.importXML(xml);

  canvas.viewbox({
    x: box.x,
    y: box.y,
    width: box.width,
    height: box.height,
  });
  const registry = modeler.get<ElementRegistryLike>("elementRegistry");
  const still = selectedIds
    .map((id) => registry.get(id))
    .filter((el): el is ModelerElementLike => !!el);
  if (still.length) selection.select(still);
}

export interface ChangeReporter {
  /** The XML most recently reported, to recognise the host's echo. */
  lastReported(): string | null;
  /** Report the current XML now (also used before Cmd/Ctrl+S). */
  flush(): Promise<void>;
  dispose(): void;
}

/**
 * Report every modeler edit (`commandStack.changed`) as the serialised XML.
 * Serialisations never overlap: edits made while one runs are folded into
 * one follow-up report.
 */
export function createChangeReporter(
  modeler: ModelerLike,
  report: (xml: string) => void,
  onError: (message: string) => void,
): ChangeReporter {
  let last: string | null = null;
  let running: Promise<void> | null = null;
  let again = false;
  let disposed = false;

  const run = async (): Promise<void> => {
    do {
      again = false;
      try {
        const { xml } = await modeler.saveXML({ format: true });
        if (disposed) return;
        if (typeof xml === "string" && xml !== last) {
          last = xml;
          report(xml);
        }
      } catch (err) {
        if (!disposed) onError(modelerErrorText(err));
      }
    } while (again && !disposed);
  };

  const flush = (): Promise<void> => {
    if (running) {
      again = true;
      return running;
    }
    running = run().finally(() => {
      running = null;
    });
    return running;
  };

  const onChanged = (): void => {
    void flush();
  };
  modeler.on("commandStack.changed", onChanged);

  return {
    lastReported: () => last,
    flush,
    dispose: () => {
      disposed = true;
      modeler.off?.("commandStack.changed", onChanged);
    },
  };
}

export interface ModelerPreviewApi {
  renderSvg(xml: string): Promise<string>;
}

interface SvgRenderer {
  importXML(xml: string): Promise<unknown>;
  saveSVG(): Promise<{ svg: string }>;
  destroy(): void;
}

export type CreateSvgRenderer = (
  container: HTMLElement,
) => Promise<SvgRenderer>;

/** Attributes of the hidden render host; exported for tests. */
export const MODELER_OFFSCREEN_HOST_STYLE =
  "position: fixed; top: 0; left: 0; width: 800px; height: 600px; " +
  "visibility: hidden; pointer-events: none; overflow: hidden; contain: strict;";

export async function renderModelerSvgOffscreen(
  xml: string,
  createRenderer: CreateSvgRenderer,
  options: { doc?: Document; hostClass?: string } = {},
): Promise<string> {
  const doc = options.doc ?? document;
  const host = doc.createElement("div");
  host.className = options.hostClass ?? "modeler-offscreen-render";
  host.setAttribute("aria-hidden", "true");
  host.setAttribute("style", MODELER_OFFSCREEN_HOST_STYLE);
  doc.body.appendChild(host);
  let renderer: SvgRenderer | null = null;
  try {
    renderer = await createRenderer(host);
    await renderer.importXML(xml);
    const { svg } = await renderer.saveSVG();
    return svg;
  } finally {
    renderer?.destroy();
    host.remove();
  }
}

const previewLoads = new Map<string, Promise<ModelerPreviewApi>>();

function previewWindow(doc: Document): Window {
  return doc.defaultView ?? window;
}

function existingPreviewApi(
  doc: Document,
  globalName: string,
): ModelerPreviewApi | undefined {
  return (previewWindow(doc) as unknown as Record<string, unknown>)[
    globalName
  ] as ModelerPreviewApi | undefined;
}

export function loadModelerPreviewApi(
  scriptUri: string,
  globalName: string,
  doc: Document = document,
  label = "diagram",
): Promise<ModelerPreviewApi> {
  if (existingPreviewApi(doc, globalName)) {
    return Promise.resolve(existingPreviewApi(doc, globalName)!);
  }
  const cacheKey = `${globalName}:${scriptUri}`;
  const cached = previewLoads.get(cacheKey);
  if (cached) return cached;
  const loading = new Promise<ModelerPreviewApi>((resolve, reject) => {
    const script = doc.createElement("script");
    const nonce = doc.querySelector<HTMLScriptElement>("script[nonce]")?.nonce;
    if (nonce) script.nonce = nonce;
    script.src = scriptUri;
    script.async = true;
    script.onload = () => {
      const api = existingPreviewApi(doc, globalName);
      if (api) resolve(api);
      else reject(new Error(`The ${label} renderer did not start.`));
    };
    script.onerror = () =>
      reject(new Error(`The ${label} renderer could not be loaded.`));
    doc.head.appendChild(script);
  }).catch((err: unknown) => {
    previewLoads.delete(cacheKey);
    throw err;
  });
  previewLoads.set(cacheKey, loading);
  return loading;
}

/** Reset cached preview loaders; tests only. */
export function resetModelerPreviewLoader(globalName?: string): void {
  if (!globalName) {
    previewLoads.clear();
    return;
  }
  for (const key of [...previewLoads.keys()]) {
    if (key.startsWith(`${globalName}:`)) previewLoads.delete(key);
  }
}

export async function handleModelerRenderPreview(
  msg: {
    format: DiagramFormatId;
    requestId: string;
    content: string;
    scriptUri: string;
  },
  post: (message: unknown) => void,
  options: { globalName: string; label?: string; doc?: Document },
): Promise<void> {
  const doc = options.doc ?? document;
  try {
    const api = await loadModelerPreviewApi(
      msg.scriptUri,
      options.globalName,
      doc,
      options.label,
    );
    const svg = await api.renderSvg(msg.content);
    post({
      type: MessageType.MODELER_PANEL_PREVIEW,
      format: msg.format,
      requestId: msg.requestId,
      svg,
    });
  } catch (err) {
    post({
      type: MessageType.MODELER_PANEL_PREVIEW,
      format: msg.format,
      requestId: msg.requestId,
      svg: "",
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
