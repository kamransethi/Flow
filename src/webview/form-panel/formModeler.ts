/**
 * Form adapter over @bpmn-io/form-js's FormEditor (spec 198 Phase C). The
 * shared modeler seam expects one object with import/save/events; the editor
 * speaks JSON schemas, so this wrapper translates the seam's XML-named
 * methods to schema import/save and maps schema changes onto the shared
 * command-stack change signal.
 */
import type { ModelerLike } from "../core/modelerPanelSync";
import { FORM_STUB, parseFormSchema } from "../extensions/form";

export interface FormCanvasLike {
  zoom(level?: string | number): unknown;
  viewbox(box?: { x: number; y: number; width: number; height: number }): {
    x: number;
    y: number;
    width: number;
    height: number;
    scale: number;
  };
}

export interface FormSelectionLike {
  get(): Array<{ id: string }>;
  select(elements: Array<{ id: string }>): void;
}

export interface FormElementRegistryLike {
  get(id: string): { id: string } | undefined;
}

export interface FormCommandStackLike {
  canUndo(): boolean;
  canRedo(): boolean;
  undo(): void;
  redo(): void;
}

export interface FormEditorActionsLike {
  trigger(action: string, options?: Record<string, unknown>): unknown;
}

export interface FormEditorLike {
  importSchema(schema: unknown): Promise<unknown>;
  saveSchema(): unknown;
  get<T>(service: string): T;
  on(event: string, callback: (...args: unknown[]) => void): void;
  off(event: string, callback: (...args: unknown[]) => void): void;
  destroy(): void;
}

export type FormModelerLike = ModelerLike;
export type CreateFormModeler = (
  container: HTMLElement,
) => Promise<FormModelerLike>;

const NOOP_CANVAS: FormCanvasLike = {
  zoom: () => undefined,
  viewbox: (box) =>
    box
      ? { ...box, scale: 1 }
      : { x: 0, y: 0, width: 100, height: 100, scale: 1 },
};

const NOOP_SELECTION: FormSelectionLike = {
  get: () => [],
  select: () => undefined,
};

const NOOP_REGISTRY: FormElementRegistryLike = {
  get: () => undefined,
};

function readService<T>(editor: FormEditorLike, name: string): T | undefined {
  try {
    return editor.get<T>(name) ?? undefined;
  } catch {
    return undefined;
  }
}

export function createFormModelerAdapter(
  editor: FormEditorLike,
): FormModelerLike {
  let loaded = false;
  const importContent = async (content: string): Promise<unknown> => {
    loaded = false;
    const schema = parseFormSchema(content);
    const result = await editor.importSchema(schema);
    loaded = true;
    return result;
  };

  return {
    importXML: importContent,

    async createDiagram(): Promise<unknown> {
      return importContent(FORM_STUB);
    },

    async saveXML(): Promise<{ xml?: string }> {
      // A failed import clears form-js to no schema; saving then would write
      // a schemaVersion-only object and overwrite the user's content.
      if (!loaded) {
        throw new Error("The form schema has not been loaded.");
      }
      return { xml: JSON.stringify(editor.saveSchema(), null, 2) };
    },

    async saveSVG(): Promise<{ svg: string }> {
      // No SVG preview pipeline for forms (spec 198 FR-008): the embed card
      // renders the schema live instead of caching an off-screen SVG.
      return { svg: "" };
    },

    get<T>(service: string): T {
      if (service === "canvas") return NOOP_CANVAS as unknown as T;
      if (service === "selection") return NOOP_SELECTION as unknown as T;
      if (service === "elementRegistry") return NOOP_REGISTRY as unknown as T;
      return (readService<T>(editor, service) ?? undefined) as unknown as T;
    },

    on(event: string, callback: () => void): void {
      editor.on(event, callback as (...args: unknown[]) => void);
    },

    off(event: string, callback: () => void): void {
      editor.off(event, callback as (...args: unknown[]) => void);
    },

    destroy(): void {
      editor.destroy();
    },
  };
}

export const createFormModeler: CreateFormModeler = async (container) => {
  const { FormEditor } = await import("@bpmn-io/form-js");
  const editor = new FormEditor({ container }) as unknown as FormEditorLike;
  return createFormModelerAdapter(editor);
};

/** Trigger a form-js editor action (undo/redo). */
export function triggerFormAction(
  modeler: ModelerLike,
  action: string,
  options?: Record<string, unknown>,
): void {
  const actions = modeler.get<FormEditorActionsLike | undefined>(
    "editorActions",
  );
  actions?.trigger(action, options);
}

/** The form editor's command stack, when available. */
export function formCommandStack(
  modeler: ModelerLike,
): { canUndo(): boolean; canRedo(): boolean } | undefined {
  return modeler.get<{ canUndo(): boolean; canRedo(): boolean } | undefined>(
    "commandStack",
  );
}
