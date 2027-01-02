/** @jest-environment jsdom */

/**
 * Form panel adapter (spec 198 Phase C): schema JSON as content, toolbar
 * undo/redo, shared zoom, error/Retry parity and the generic MODELER_* sync.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MessageType } from "../../../shared/messageTypes";
import { FormApp } from "../../../webview/form-panel/FormApp";
import {
  createFormModelerAdapter,
  type FormEditorLike,
} from "../../../webview/form-panel/formModeler";
import {
  EMPTY_FORM_TOOLBAR_STATE,
  actionRedo,
  actionUndo,
  actionZoomStep,
  applyFormZoom,
  clampFormZoom,
  readFormToolbarState,
} from "../../../webview/form-panel/formEditorControls";
import type { ModelerLike } from "../../../webview/core/modelerPanelSync";
import { FORM_STUB, parseFormSchema } from "../../../webview/extensions/form";
import { importInPlace } from "../../../webview/core/modelerPanelSync";

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

class FakeEditor implements FormEditorLike {
  schema: unknown = null;
  listeners = new Map<string, Array<(...args: unknown[]) => void>>();
  commandStack = { canUndo: () => true, canRedo: () => false };
  editorActions = { trigger: jest.fn() };
  importSchema = jest.fn(async (schema: unknown) => {
    if (JSON.stringify(schema).includes("broken")) {
      throw new Error("invalid form schema");
    }
    this.schema = schema;
    return { warnings: [] };
  });
  saveSchema = jest.fn(() => this.schema);
  destroy = jest.fn();
  get<T>(service: string): T {
    const services: Record<string, unknown> = {
      commandStack: this.commandStack,
      editorActions: this.editorActions,
    };
    if (!(service in services)) throw new Error(`unknown service ${service}`);
    return services[service] as T;
  }
  on(event: string, callback: (...args: unknown[]) => void): void;
  on(
    event: string,
    priority: number,
    callback: (...args: unknown[]) => void,
  ): void;
  on(
    event: string,
    priorityOrCallback: number | ((...args: unknown[]) => void),
    callback?: (...args: unknown[]) => void,
  ): void {
    const handler =
      typeof priorityOrCallback === "function" ? priorityOrCallback : callback;
    if (!handler) return;
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), handler]);
  }
  off(event: string, callback: (...args: unknown[]) => void): void {
    this.listeners.set(
      event,
      (this.listeners.get(event) ?? []).filter((cb) => cb !== callback),
    );
  }
  emit(event: string): void {
    for (const cb of [...(this.listeners.get(event) ?? [])]) cb();
  }
}

const flush = () => act(async () => new Promise((r) => setTimeout(r, 0)));

describe("createFormModelerAdapter", () => {
  it("imports and saves schema JSON, and reports empty SVG", async () => {
    const editor = new FakeEditor();
    const adapter = createFormModelerAdapter(editor);
    const changed = jest.fn();
    adapter.on("commandStack.changed", changed);
    const schema = parseFormSchema(FORM_STUB);

    await adapter.importXML(FORM_STUB);
    expect(editor.importSchema).toHaveBeenCalledWith(schema);
    editor.emit("commandStack.changed");
    expect(changed).toHaveBeenCalledTimes(1);

    const saved = await adapter.saveXML();
    expect(JSON.parse(saved.xml ?? "")).toMatchObject({
      type: "default",
      components: expect.any(Array),
    });
    expect(await adapter.saveSVG()).toEqual({ svg: "" });

    await importInPlace(adapter, '{"type":"default","components":[]}');
    expect(editor.importSchema).toHaveBeenLastCalledWith({
      type: "default",
      components: [],
    });

    adapter.destroy();
    expect(editor.destroy).toHaveBeenCalled();
  });

  it("rejects malformed or shape-invalid schema JSON", async () => {
    const editor = new FakeEditor();
    const adapter = createFormModelerAdapter(editor);
    await expect(adapter.importXML("{not json")).rejects.toThrow(
      /not valid JSON/,
    );
    await expect(adapter.importXML('{"type":"default"}')).rejects.toThrow(
      /components array/,
    );
    await expect(adapter.importXML("[]")).rejects.toThrow(/JSON object/);
    expect(editor.importSchema).not.toHaveBeenCalled();
  });

  it("refuses to save before a successful import so a failed file is never overwritten", async () => {
    const editor = new FakeEditor();
    const adapter = createFormModelerAdapter(editor);
    await expect(adapter.saveXML()).rejects.toThrow(/has not been loaded/);

    await adapter.importXML(FORM_STUB);
    expect(await adapter.saveXML()).toMatchObject({ xml: expect.any(String) });

    editor.importSchema.mockRejectedValueOnce(new Error("invalid schema"));
    await expect(adapter.importXML('{"components":[]}')).rejects.toThrow(
      /invalid schema/,
    );
    await expect(adapter.saveXML()).rejects.toThrow(/has not been loaded/);
  });

  it("starts an empty document from the stub schema", async () => {
    const editor = new FakeEditor();
    const adapter = createFormModelerAdapter(editor);
    await adapter.createDiagram?.();
    expect(editor.importSchema).toHaveBeenCalledWith(
      parseFormSchema(FORM_STUB),
    );
  });

  it("returns safe no-op canvas/selection services and delegates editor services", () => {
    const editor = new FakeEditor();
    const adapter = createFormModelerAdapter(editor);
    const canvas = adapter.get<{
      zoom(level?: number): unknown;
      viewbox(): { scale: number };
    }>("canvas");
    expect(canvas.zoom(2)).toBeUndefined();
    expect(canvas.viewbox().scale).toBe(1);
    expect(
      adapter.get<{ get(id: string): unknown }>("elementRegistry").get("x"),
    ).toBe(undefined);
    expect(
      adapter.get<{ trigger(action: string): unknown }>("editorActions"),
    ).toBe(editor.editorActions);
    expect(adapter.get<{ canUndo(): boolean }>("commandStack").canUndo()).toBe(
      true,
    );
  });
});

describe("formEditorControls", () => {
  it("reads undo/redo state and triggers editor actions", () => {
    expect(readFormToolbarState(null)).toBe(EMPTY_FORM_TOOLBAR_STATE);
    const editor = new FakeEditor();
    const modeler = createFormModelerAdapter(editor);
    expect(readFormToolbarState(modeler)).toEqual({
      ready: true,
      canUndo: true,
      canRedo: false,
    });
    actionUndo(modeler);
    actionRedo(modeler);
    expect(editor.editorActions.trigger.mock.calls).toEqual([
      ["undo", undefined],
      ["redo", undefined],
    ]);
  });

  it("clamps and applies zoom on the form canvas", () => {
    const host = document.createElement("div");
    host.id = "form-canvas";
    document.body.appendChild(host);
    const setProperty = jest.spyOn(host.style, "setProperty");
    expect(clampFormZoom(10)).toBe(50);
    expect(clampFormZoom(500)).toBe(200);
    expect(actionZoomStep(100, 1)).toBe(125);
    expect(actionZoomStep(100, -1)).toBe(75);
    expect(applyFormZoom(150)).toBe(150);
    expect(setProperty).toHaveBeenCalledWith("zoom", "150%");
    host.remove();
  });
});

describe("FormApp", () => {
  let host: HTMLDivElement;
  let root: Root;
  let modeler: FakeFormModeler;
  const posted: Array<Record<string, unknown>> = [];
  const post = (m: unknown) => posted.push(m as Record<string, unknown>);
  const createModeler = async () => {
    modeler = new FakeFormModeler();
    return modeler;
  };

  beforeEach(() => {
    posted.length = 0;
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
        <FormApp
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

  it("file mode: an edit posts MODELER_DOCUMENT_CHANGED with format form", async () => {
    await mount({ content: FORM_STUB, mode: "file" });
    modeler.xml = '{"type":"default","components":[{"type":"textfield"}]}';
    await act(async () => modeler.emit("commandStack.changed"));
    await flush();
    expect(posted).toContainEqual({
      type: MessageType.MODELER_DOCUMENT_CHANGED,
      format: "form",
      content: modeler.xml,
    });
  });

  it("file mode: Save tracks Saved/Unsaved, saves latest schema and keeps dirty on failure", async () => {
    await mount({ content: FORM_STUB, mode: "file" });
    const tag = () => host.querySelector(".ui-panel-shell-tag")?.textContent;
    const save = () =>
      host.querySelector<HTMLButtonElement>(
        '[data-slot="actions"] .ui-button-primary',
      );
    expect(tag()).toBe("Saved");
    expect(save()?.disabled).toBe(true);

    modeler.xml = '{"type":"default","components":[{"type":"textfield"}]}';
    await act(async () => modeler.emit("commandStack.changed"));
    await flush();
    expect(tag()).toBe("Unsaved");
    expect(save()?.disabled).toBe(false);

    await act(async () => save()?.click());
    await flush();
    const request = posted
      .filter((m) => m.type === MessageType.MODELER_DOCUMENT_SAVE)
      .pop();
    expect(request).toMatchObject({
      type: MessageType.MODELER_DOCUMENT_SAVE,
      format: "form",
      content: modeler.xml,
    });
    expect(tag()).toBe("Saving\u2026");
    expect(save()?.disabled).toBe(true);
    await hostMessage({
      type: MessageType.MODELER_DOCUMENT_SAVE_RESULT,
      format: "form",
      requestId: "stale-request",
      ok: true,
    });
    expect(tag()).toBe("Saving\u2026");
    expect(save()?.disabled).toBe(true);
    await hostMessage({
      type: MessageType.MODELER_DOCUMENT_SAVE_RESULT,
      format: "form",
      requestId: request?.requestId,
      ok: true,
    });
    expect(tag()).toBe("Saved");
    expect(save()?.disabled).toBe(true);

    modeler.xml = '{"type":"default","components":[{"type":"button"}]}';
    await act(async () => modeler.emit("commandStack.changed"));
    await flush();
    await act(async () => save()?.click());
    await flush();
    const failed = posted
      .filter((m) => m.type === MessageType.MODELER_DOCUMENT_SAVE)
      .pop();
    await hostMessage({
      type: MessageType.MODELER_DOCUMENT_SAVE_RESULT,
      format: "form",
      requestId: failed?.requestId,
      ok: false,
      error: "disk full",
    });
    expect(tag()).toBe("Unsaved");
    const alert = host.querySelector(".ui-inline-error");
    expect(alert?.textContent).toContain("The diagram could not be saved");
    expect(alert?.textContent).toContain("disk full");
    const retry = Array.from(
      host.querySelectorAll<HTMLButtonElement>(
        ".ui-inline-error-actions button",
      ),
    ).find((button) => button.textContent?.includes("Retry"));
    expect(retry).toBeDefined();
    await act(async () => retry?.click());
    await flush();
    expect(
      posted.filter((m) => m.type === MessageType.MODELER_DOCUMENT_SAVE).length,
    ).toBe(3);
  });

  it("block mode: Cmd/Ctrl+S applies to note and an edit shows the Unsaved tag", async () => {
    await mount({ content: FORM_STUB, mode: "block" });
    const tag = host.querySelector<HTMLElement>(".ui-panel-shell-tag");
    expect(tag?.hidden).toBe(true);
    modeler.xml = '{"type":"default","components":[{"type":"textfield"}]}';
    await act(async () => modeler.emit("commandStack.changed"));
    await flush();
    expect(tag?.hidden).toBe(false);
    expect(tag?.textContent).toBe("Unsaved");

    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "s",
          ctrlKey: true,
          bubbles: true,
        }),
      );
    });
    await flush();
    expect(posted).toContainEqual({
      type: MessageType.MODELER_PANEL_SAVE,
      format: "form",
      requestId: "r1",
      content: modeler.xml,
      svg: "",
    });
  });

  it("file mode: echo ignored, external updates import in place", async () => {
    await mount({ content: FORM_STUB, mode: "file" });
    modeler.xml = '{"type":"default","components":[]}';
    await act(async () => modeler.emit("commandStack.changed"));
    await flush();
    const imports = modeler.importXML.mock.calls.length;
    await hostMessage({
      type: MessageType.MODELER_DOCUMENT_UPDATE,
      format: "form",
      content: modeler.xml,
    });
    expect(modeler.importXML.mock.calls.length).toBe(imports);

    await hostMessage({
      type: MessageType.MODELER_DOCUMENT_UPDATE,
      format: "form",
      content: '{"type":"default","components":[{"type":"button"}]}',
    });
    expect(modeler.importXML).toHaveBeenLastCalledWith(
      '{"type":"default","components":[{"type":"button"}]}',
    );
  });

  it("an empty file starts a new form from the stub", async () => {
    await mount({ content: "", mode: "file" });
    expect(modeler.createDiagram).toHaveBeenCalled();
  });

  it("shows an import error with InlineError and Retry", async () => {
    await mount({ content: "broken", mode: "file" });
    const alert = host.querySelector(".ui-inline-error");
    expect(alert?.getAttribute("role")).toBe("alert");
    expect(alert?.textContent).toContain("This diagram could not be opened");
    expect(alert?.textContent).toContain("bad schema");
    const retry = () =>
      Array.from(
        host.querySelectorAll<HTMLButtonElement>(
          ".ui-inline-error-actions button",
        ),
      ).find((button) => button.textContent?.includes("Retry"));
    expect(retry()).toBeDefined();

    modeler.importXML.mockImplementationOnce(async () => undefined);
    await act(async () => retry()?.click());
    await flush();
    expect(host.querySelector(".ui-inline-error")).toBeNull();
  });

  it("a failed import cannot Apply a block to the note", async () => {
    await mount({ content: "broken", mode: "block" });
    const apply = host.querySelector<HTMLButtonElement>(
      '[data-slot="actions"] .ui-button-primary',
    );
    expect(apply?.disabled).toBe(true);
    await act(async () => apply?.click());
    await flush();
    expect(posted.some((m) => m.type === MessageType.MODELER_PANEL_SAVE)).toBe(
      false,
    );
  });

  it("a failed import does not report changes on Ctrl/Cmd+S in file mode", async () => {
    await mount({ content: "broken", mode: "file" });
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "s",
          ctrlKey: true,
          bubbles: true,
        }),
      );
    });
    await flush();
    expect(
      posted.some((m) => m.type === MessageType.MODELER_DOCUMENT_CHANGED),
    ).toBe(false);
  });

  it("block mode: Apply posts schema JSON with an empty SVG", async () => {
    await mount({ content: FORM_STUB, mode: "block" });
    const apply = host.querySelector<HTMLButtonElement>(
      '[data-slot="actions"] .ui-button-primary',
    );
    await act(async () => apply?.click());
    await flush();
    expect(posted).toContainEqual({
      type: MessageType.MODELER_PANEL_SAVE,
      format: "form",
      requestId: "r1",
      content: modeler.xml,
      svg: "",
    });
  });

  it("block mode: an apply failure is shown with Retry", async () => {
    await mount({ content: FORM_STUB, mode: "block" });
    modeler.saveXML.mockRejectedValueOnce(new Error("save failed"));
    const apply = host.querySelector<HTMLButtonElement>(
      '[data-slot="actions"] .ui-button-primary',
    );
    await act(async () => apply?.click());
    await flush();
    const alert = host.querySelector(".ui-inline-error");
    expect(alert?.textContent).toContain(
      "The diagram could not be applied to the note",
    );
    expect(alert?.textContent).toContain("save failed");
    expect(alert?.textContent).toContain("Retry");
  });

  it("renders the shared header, toolbar and zoom controls", async () => {
    await mount({ content: FORM_STUB, mode: "file" });
    expect(host.textContent).toContain("Form");
    expect(
      host.querySelector('[role="toolbar"][aria-label="Form designer"]'),
    ).not.toBeNull();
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
    expect(host.textContent).toContain("125%");
    const fit = host.querySelector<HTMLButtonElement>(
      '[data-slot="fit"] button',
    );
    await act(async () => fit?.click());
    expect(host.textContent).toContain("100%");
  });
});

class FakeFormModeler implements ModelerLike {
  xml = FORM_STUB;
  listeners = new Map<string, Array<() => void>>();
  canvas = {
    zoom: jest.fn(),
    viewbox: () => ({ x: 0, y: 0, width: 100, height: 100, scale: 1 }),
  };
  editorActions = { trigger: jest.fn() };
  commandStack = { canUndo: () => true, canRedo: () => false };
  importXML = jest.fn(async (content: string) => {
    if (content.includes("broken")) throw new Error("bad schema");
    this.xml = content;
  });
  createDiagram = jest.fn(async () => {
    this.xml = FORM_STUB;
  });
  saveXML = jest.fn(async () => ({ xml: this.xml }));
  saveSVG = jest.fn(async () => ({ svg: "" }));
  destroy = jest.fn();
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
}
