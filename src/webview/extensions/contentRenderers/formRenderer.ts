// src/webview/extensions/contentRenderers/formRenderer.ts
//
// Live form embed card (spec 198 Phase C): a ```form block (or linked .form
// file) is rendered with the form-js Form viewer directly in the note, like
// the live spreadsheet grid. It owns its DOM and disposes the Form instance in
// disposePreview; there is no cached preview comment and no off-screen SVG
// round trip.
import { MessageType } from "../../../shared/messageTypes";
import { emitExtensionEvent } from "../../core/extensionEventBus";
import { disposeEmbedCards } from "../../core/uiDomEmbedCard";
import { saveEmbedFileAction, embedExportName } from "../../core/embedExport";
import { FORM_STUB, parseFormSchema, type FormSchemaShape } from "../form";
import { registerRenderer } from "./index";
import {
  createRendererCard,
  openEditorLabel,
  requestOpenEditor,
} from "./rendererCard";
import type { ContentRenderer, ExternalRenderContext } from "./types";

interface FormViewLike {
  importSchema(
    schema: unknown,
    data?: Record<string, unknown>,
  ): Promise<unknown>;
  destroy(): void;
}

type FormViewFactory = (container: HTMLElement) => Promise<FormViewLike>;

const defaultFormViewFactory: FormViewFactory = async (container) => {
  const { Form } = await import("@bpmn-io/form-js");
  return new Form({ container }) as unknown as FormViewLike;
};

function errorText(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  return typeof err === "string" && err ? err : "Unknown error";
}

/** Live form instances keyed by the wrapper element they own. */
const liveForms = new Map<HTMLElement, FormViewLike>();

function destroyLiveForm(wrapper: HTMLElement): void {
  const form = liveForms.get(wrapper);
  if (!form) return;
  liveForms.delete(wrapper);
  try {
    form.destroy();
  } catch {
    // The engine may already be torn down by a parent DOM removal.
  }
}

export function disposeFormEmbeds(element: HTMLElement): void {
  const wrappers = element.matches("[data-form-live]")
    ? [element]
    : Array.from(element.querySelectorAll<HTMLElement>("[data-form-live]"));
  for (const wrapper of wrappers) destroyLiveForm(wrapper);
}

async function mountLiveForm(
  wrapper: HTMLElement,
  schema: FormSchemaShape,
  card: ReturnType<typeof createRendererCard>,
  openEditor: () => void,
  factory: FormViewFactory = defaultFormViewFactory,
): Promise<void> {
  let destroyed = false;
  let pending: FormViewLike | null = null;
  const discardPending = (): void => {
    if (!pending) return;
    const view = pending;
    pending = null;
    try {
      view.destroy();
    } catch {
      // ignore engine teardown failures on the error path
    }
  };
  card.onDestroy(() => {
    destroyed = true;
    discardPending();
    destroyLiveForm(wrapper);
  });

  try {
    pending = await factory(wrapper);
    if (destroyed) {
      discardPending();
      return;
    }
    await pending.importSchema(schema, {});
    if (destroyed) {
      discardPending();
      return;
    }
    liveForms.set(wrapper, pending);
    pending = null;
  } catch (err) {
    discardPending();
    destroyLiveForm(wrapper);
    if (!destroyed) {
      card.showError({
        message: "This form preview could not be rendered",
        reason: errorText(err),
        hint: "Fix the form schema in the Markdown source, or open the editor to start again.",
        actions: [
          { label: "Open editor", onClick: openEditor, variant: "secondary" },
        ],
      });
    }
  }
}

const formRenderer: ContentRenderer = {
  format: "form",
  fileExtension: ".form",
  label: "Form",
  liveRegionSelector: "[data-form-live]",

  parseContent(raw: string): unknown {
    return raw || null;
  },

  renderPreview(
    content: unknown,
    filePath?: string | null,
    context?: ExternalRenderContext,
  ): HTMLElement {
    const raw = typeof content === "string" ? content : "";
    let schema: FormSchemaShape | null = null;
    let schemaError: string | null = null;
    if (raw.trim()) {
      try {
        schema = parseFormSchema(raw);
      } catch (err) {
        schemaError = errorText(err);
      }
    }

    const card = createRendererCard({
      type: "form",
      label: "Form",
      openEditorLabel: openEditorLabel("Form editor"),
      context,
      copy: {
        label: "Copy form schema",
        getText: () => (raw.trim() ? raw : null),
        disabledReason: "The form schema is empty",
      },
      exportActions: () => [
        saveEmbedFileAction({
          format: "form",
          data: schema && raw.trim() ? raw : null,
          name: context?.exportName ?? embedExportName(filePath, "form"),
          disabledReason: schema
            ? "The form schema is empty"
            : "There is no valid form schema to save",
        }),
      ],
    });
    const openEditor = () => requestOpenEditor(card.root, context);

    if (!raw.trim()) {
      card.showEmpty({
        icon: "symbol-structure",
        title: "Empty form",
        description: "Open the editor to design the form.",
        action: { label: "Open editor", onClick: openEditor },
      });
    } else if (!schema) {
      card.showError({
        message: "This form could not be read",
        reason: schemaError ?? undefined,
        hint: "Fix the form schema in the Markdown source, or open the editor to start again.",
        actions: [
          { label: "Open editor", onClick: openEditor, variant: "secondary" },
        ],
      });
    } else {
      const wrapper = document.createElement("div");
      wrapper.className = "form-live-preview";
      wrapper.setAttribute("data-form-live", "");
      wrapper.setAttribute("aria-label", "Live form preview");
      card.showPreview(wrapper);
      void mountLiveForm(wrapper, schema, card, openEditor);
    }
    return card.root;
  },

  disposePreview(element: HTMLElement): void {
    disposeFormEmbeds(element);
    disposeEmbedCards(element);
  },

  openEditor(
    content: unknown,
    requestId: string,
    _filePath?: string | null,
    origin?,
  ): void {
    const raw = typeof content === "string" ? content : "";
    const schema = raw.trim() ? raw : FORM_STUB;
    emitExtensionEvent("diagram:open-form", {
      format: "form",
      requestId,
      content: schema,
      ...(origin ? { origin } : {}),
    });
  },

  onSaved: MessageType.MODELER_SAVED,

  extractSavedContent(msg: Record<string, unknown>): string {
    return typeof msg.content === "string" ? msg.content : "";
  },

  serializeContent(data: unknown): string {
    return typeof data === "string" ? data : "";
  },

  defaultFilename(docName: string, index: number): string {
    return `${docName}-form-${index}.form`;
  },

  stub: FORM_STUB,
};

registerRenderer(formRenderer);
