/** @jest-environment jsdom */

/**
 * Form live embed card (spec 198 Phase C): renders the form-js viewer in the
 * embed card, disposes it on re-render/removal, and shows distinct error
 * branches for malformed JSON and engine failures.
 */
import { contentRendererRegistry } from "../../../webview/extensions/contentRenderers";
import "../../../webview/extensions/contentRenderers/formRenderer";
import { disposeEmbedCards } from "../../../webview/core/uiDomEmbedCard";
import { copyToClipboard } from "../../../webview/utils/clipboardUtils";
import { FORM_STUB } from "../../../webview/extensions/form";
import { MessageType } from "../../../shared/messageTypes";
import type {
  ContentRenderer,
  ExternalRenderContext,
} from "../../../webview/extensions/contentRenderers/types";

let mockNextImportError: Error | null = null;
const mockFormInstances: Array<{
  container: HTMLElement;
  importSchema: jest.Mock;
  destroy: jest.Mock;
}> = [];

jest.mock("@bpmn-io/form-js", () => {
  class Form {
    container: HTMLElement;
    importSchema = jest.fn(async (_schema: unknown, _data?: unknown) => {
      if (mockNextImportError) {
        const error = mockNextImportError;
        mockNextImportError = null;
        throw error;
      }
      return { warnings: [] };
    });
    destroy = jest.fn();
    constructor(options: { container?: HTMLElement }) {
      this.container = options.container as HTMLElement;
      mockFormInstances.push(this);
    }
  }
  return { Form };
});

jest.mock("../../../webview/utils/clipboardUtils", () => ({
  copyToClipboard: jest.fn().mockResolvedValue(true),
}));

const copy = copyToClipboard as jest.Mock;
const formRenderer = contentRendererRegistry.get("form") as ContentRenderer;

const posted: Array<Record<string, unknown>> = [];
(window as unknown as { vscode: unknown }).vscode = {
  postMessage: (msg: Record<string, unknown>) => posted.push(msg),
};

const flush = async (): Promise<void> => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
};

function render(
  raw: string,
  filePath: string | null = null,
  context: ExternalRenderContext = { draftId: "draft-1" },
) {
  const host = document.createElement("div");
  host.className = "drawing-block-preview";
  const el = formRenderer.renderPreview(
    formRenderer.parseContent(raw),
    filePath,
    context,
  );
  host.appendChild(el);
  document.body.appendChild(host);
  return { host, el };
}

const action = (el: HTMLElement, name: string) =>
  el.querySelector<HTMLButtonElement>(
    `.ui-embed-card-toolbar [data-action="${name}"]`,
  );

beforeEach(() => {
  document.body.innerHTML = "";
  posted.length = 0;
  copy.mockClear();
  mockFormInstances.length = 0;
  mockNextImportError = null;
});

describe("Form live embed card", () => {
  it("renders the form-js viewer live in the card with the shared toolbar", async () => {
    const { el } = render(FORM_STUB);
    expect(el.classList.contains("ui-embed-card")).toBe(true);
    expect(el.dataset.embedType).toBe("form");
    expect(el.getAttribute("aria-label")).toBe("Form");
    const live = el.querySelector<HTMLElement>("[data-form-live]");
    expect(live).not.toBeNull();
    expect(live?.classList.contains("form-live-preview")).toBe(true);
    await flush();
    expect(mockFormInstances).toHaveLength(1);
    expect(mockFormInstances[0].container).toBe(live);
    expect(mockFormInstances[0].importSchema).toHaveBeenCalledWith(
      JSON.parse(FORM_STUB),
      {},
    );

    expect(action(el, "copy")?.getAttribute("aria-label")).toBe(
      "Copy form schema",
    );
    expect(action(el, "open")?.getAttribute("aria-label")).toBe(
      "Open in Form editor",
    );
    expect(action(el, "export")).not.toBeNull();
  });

  it("copies the schema and exports it as a .form file", async () => {
    const { el } = render(FORM_STUB, "./forms/intake.form");
    action(el, "copy")!.click();
    await flush();
    expect(copy).toHaveBeenCalledWith(FORM_STUB);

    action(el, "export")!.click();
    const item = document.querySelector<HTMLElement>(
      '.ui-menu [data-id="save-form"]',
    );
    expect(item).not.toBeNull();
    item?.click();
    expect(posted).toContainEqual(
      expect.objectContaining({
        type: MessageType.EXPORT_EMBED_FILE,
        format: "form",
        suggestedName: "intake.form",
        data: FORM_STUB,
      }),
    );
  });

  it("disposes the live form instance on disposePreview", async () => {
    const { host, el } = render(FORM_STUB);
    await flush();
    expect(mockFormInstances).toHaveLength(1);
    formRenderer.disposePreview?.(host);
    expect(mockFormInstances[0].destroy).toHaveBeenCalledTimes(1);
    expect(el.querySelector("[data-form-live]")).not.toBeNull();
  });

  it("destroys the form when the card is destroyed before import finishes", async () => {
    const { el } = render(FORM_STUB);
    disposeEmbedCards(el);
    await flush();
    for (const instance of mockFormInstances) {
      expect(instance.destroy).toHaveBeenCalledTimes(1);
    }
  });

  it("shows the distinct error branch for malformed JSON", () => {
    const { el } = render("{not json");
    expect(el.dataset.state).toBe("error");
    expect(el.querySelector(".ui-inline-error")?.textContent).toContain(
      "This form could not be read",
    );
    expect(el.querySelector("[data-form-live]")).toBeNull();
    expect(
      el.querySelector<HTMLButtonElement>(".ui-inline-error-actions button")
        ?.textContent,
    ).toBe("Open editor");
    expect(mockFormInstances).toHaveLength(0);
  });

  it("shows the distinct error branch when the engine rejects the schema", async () => {
    mockNextImportError = new Error("schema import failed");
    const { el } = render(FORM_STUB);
    await flush();
    expect(el.dataset.state).toBe("error");
    const error = el.querySelector(".ui-inline-error");
    expect(error?.textContent).toContain(
      "This form preview could not be rendered",
    );
    expect(error?.textContent).toContain("schema import failed");
    expect(mockFormInstances).toHaveLength(1);
    expect(mockFormInstances[0].destroy).toHaveBeenCalledTimes(1);
  });

  it("shows the empty state for an empty form block", () => {
    const { el } = render("   ");
    expect(el.dataset.state).toBe("empty");
    expect(el.textContent).toContain("Empty form");
    expect(
      el.querySelector<HTMLButtonElement>(".ui-embed-card-body button")
        ?.textContent,
    ).toBe("Open editor");
  });

  it("uses the generic MODELER_* contract with the form discriminator", () => {
    expect(formRenderer.label).toBe("Form");
    expect(formRenderer.defaultFilename("intake", 1)).toBe(
      "intake-form-1.form",
    );
    expect(formRenderer.onSaved).toBe(MessageType.MODELER_SAVED);
    expect(formRenderer.derivedPreview).toBeUndefined();
    expect(formRenderer.extractSavedContent({ content: FORM_STUB })).toBe(
      FORM_STUB,
    );
    const opened: unknown[] = [];
    const onOpen = (event: Event) => opened.push((event as CustomEvent).detail);
    window.addEventListener("diagram:open-form", onOpen);
    formRenderer.openEditor(FORM_STUB, "r1");
    formRenderer.openEditor("", "r2");
    window.removeEventListener("diagram:open-form", onOpen);
    expect(opened).toEqual([
      { format: "form", requestId: "r1", content: FORM_STUB },
      { format: "form", requestId: "r2", content: FORM_STUB },
    ]);
  });
});
