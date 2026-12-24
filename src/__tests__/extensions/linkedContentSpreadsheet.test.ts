/** @jest-environment jsdom */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import {
  isLinkedContentControl,
  LinkedContentNode,
  LinkedContentTableNode,
} from "../../webview/extensions/LinkedContentNode";
import { registerRenderer } from "../../webview/extensions/contentRenderers";
import type { ContentRenderer } from "../../webview/extensions/contentRenderers/types";
import { MessageType } from "../../shared/messageTypes";
import { emitExtensionEvent } from "../../webview/core/extensionEventBus";
import { resetExternalResourceBrokerForTests } from "../../webview/core/externalResourceBroker";
import { resetExternalDraftsForTests } from "../../webview/core/pendingExternalWrites";
import { createRendererCard } from "../../webview/extensions/contentRenderers/rendererCard";
import { disposeEmbedCards } from "../../webview/core/uiDomEmbedCard";
import { installDialogPolyfill } from "../helpers/dialogPolyfill";

installDialogPolyfill();

const flush = () => new Promise<void>((r) => setTimeout(r, 0));

/** Opens the card's ⋯ menu inside `root` and returns its entry ids. */
function openMore(root: HTMLElement): string[] {
  const more = root.querySelector<HTMLButtonElement>(
    '.ui-embed-card-toolbar [data-action="more"]',
  );
  if (!more) throw new Error("no More button");
  more.click();
  return Array.from(
    document.querySelectorAll<HTMLElement>(".ui-menu [data-id]"),
  ).map((el) => el.dataset.id ?? "");
}

function menuItem(id: string): HTMLButtonElement {
  const item = document.querySelector<HTMLButtonElement>(
    `.ui-menu [data-id="${id}"]`,
  );
  if (!item) throw new Error(`no menu item ${id}`);
  return item;
}

function closeMenus(): void {
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  document.querySelectorAll(".ui-menu").forEach((m) => m.remove());
}

async function submitFileName(name: string): Promise<void> {
  const input = document.querySelector<HTMLInputElement>(
    "#linked-content-filename-input",
  );
  if (!input) throw new Error("no file name dialog");
  input.value = name;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  document
    .querySelector<HTMLButtonElement>(".ui-dialog .ui-button-primary")!
    .click();
  await flush();
}

// A minimal spreadsheet-shaped renderer registered for this test only. The
// embedded block is a static, read-only preview — parseContent/renderPreview
// build an ordinary HTML table from the raw CSV, same as any other format.
const testSpreadsheetRenderer: ContentRenderer = {
  format: "spreadsheet",
  fileExtension: ".csv",
  requiresExternal: true,
  contentType: "table",
  parseContent: (raw: string) => ({ csvBody: raw, meta: null, rows: [] }),
  renderPreview: (content: any, _filePath, context) => {
    const card = createRendererCard({
      type: "spreadsheet",
      label: "Spreadsheet",
      openEditorLabel: "Open in spreadsheet editor",
      context,
    });
    const el = document.createElement("div");
    el.textContent = content?.csvBody ?? "";
    card.showPreview(el);
    return card.root;
  },
  disposePreview: disposeEmbedCards,
  openEditor: (content: any, requestId: string) => {
    emitExtensionEvent("diagram:open-spreadsheet", {
      requestId,
      csv: content?.csvBody ?? "",
      meta: content?.meta ?? null,
    });
  },
  onSaved: MessageType.SPREADSHEET_SAVED,
  extractSavedContent: (msg: Record<string, unknown>) =>
    (msg.csv as string) ?? "",
  serializeContent: (d) =>
    typeof d === "string" ? d : ((d as any)?.csvBody ?? ""),
  defaultFilename: (docName, i) => `${docName}-spreadsheet-${i}.csv`,
  stub: "A,B\n,",
};
registerRenderer(testSpreadsheetRenderer);

function makeEditor() {
  return new Editor({
    extensions: [
      StarterKit.configure({ undoRedo: false }),
      LinkedContentNode,
      LinkedContentTableNode,
      Markdown.configure({ markedOptions: { gfm: true, breaks: true } }),
    ],
    content: "<p></p>",
  });
}

describe("LinkedContentNode — spreadsheet (static, read-only preview)", () => {
  afterEach(() => {
    resetExternalResourceBrokerForTests();
    resetExternalDraftsForTests();
    jest.restoreAllMocks();
  });

  it("has no header actions: one Open editor on the card, storage actions in ⋯", () => {
    const editor = makeEditor();
    editor.commands.insertContent({
      type: "linkedContentTable",
      attrs: {
        format: "spreadsheet",
        mode: "external",
        filePath: "./sheet.csv",
        name: "sheet",
      },
    });
    const root = editor.view.dom as HTMLElement;
    expect(root.querySelector(".linked-content-mode-toggle")).toBeNull();
    expect(root.querySelector(".drawing-block-edit-btn")).toBeNull();
    expect(root.querySelector(".linked-content-save-btn")).toBeNull();
    expect(root.querySelectorAll('[data-action="open"]')).toHaveLength(1);
    // A file-only format offers no Inline/File switch.
    const ids = openMore(root);
    expect(ids).toEqual(["rename-file", "save-file"]);
    closeMenus();
    editor.destroy();
  });

  it("offers Save to a file… for an inline format (bpmn)", () => {
    const editor = makeEditor();
    editor.commands.insertContent({
      type: "linkedContent",
      attrs: { format: "bpmn", mode: "inline", filePath: null, name: null },
    });
    const root = editor.view.dom as HTMLElement;
    expect(root.querySelector(".linked-content-mode-toggle")).toBeNull();
    expect(openMore(root)).toEqual(["store-file"]);
    closeMenus();
    editor.destroy();
  });

  it("shows the card's loading state while the linked file is read", () => {
    const editor = makeEditor();
    editor.commands.insertContent({
      type: "linkedContentTable",
      attrs: {
        format: "spreadsheet",
        mode: "external",
        filePath: "./sheet.csv",
        name: "sheet",
      },
    });
    const card = editor.view.dom.querySelector<HTMLElement>(".ui-embed-card");
    expect(card?.dataset.state).toBe("loading");
    expect(card?.querySelector(".ui-embed-card-loading")).not.toBeNull();
    editor.destroy();
  });

  it("shows the card's missing-file state when the linked file is missing", () => {
    const editor = makeEditor();
    editor.commands.insertContent({
      type: "linkedContentTable",
      attrs: {
        format: "spreadsheet",
        mode: "external",
        filePath: "./gone.csv",
        name: "gone",
      },
    });
    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.LINKED_FILE_CHANGED,
          filePath: "./gone.csv",
          exists: false,
        },
      }),
    );
    const card = editor.view.dom.querySelector<HTMLElement>(".ui-embed-card");
    expect(card?.dataset.state).toBe("missing");
    expect(card?.textContent).toContain("./gone.csv");
    expect(card?.querySelector('[data-action="locate"]')).not.toBeNull();
    editor.destroy();
  });

  it("renders a static preview from the linked CSV after LINKED_FILE_READ", () => {
    let readRequestId = "";
    window.addEventListener(
      "linkedContent:readFile",
      ((event: CustomEvent) => {
        readRequestId = event.detail.requestId;
      }) as EventListener,
      { once: true },
    );
    const editor = makeEditor();
    editor.commands.insertContent({
      type: "linkedContentTable",
      attrs: {
        format: "spreadsheet",
        mode: "external",
        filePath: "./sheet.csv",
        name: "sheet",
      },
    });

    const raw = "Item,Total\nWidget,=A2";
    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.LINKED_FILE_READ,
          filePath: "./sheet.csv",
          content: raw,
          requestId: readRequestId,
        },
      }),
    );

    // No live ProseMirror table is built for the embedded block anymore —
    // just a static preview containing the raw CSV.
    expect(editor.view.dom.querySelector("table")).toBeNull();
    expect(editor.view.dom.textContent).toContain(raw);
    editor.destroy();
  });

  it("persists the filePath onto the node after LINKED_FILE_CREATED for a brand-new (filePath: null) spreadsheet", async () => {
    const editor = makeEditor();
    editor.commands.insertContent({
      type: "linkedContentTable",
      attrs: {
        format: "spreadsheet",
        mode: "external",
        filePath: null,
        name: null,
      },
    });

    // A brand-new spreadsheet shows "No file yet" with Create file…, which
    // asks for the name; submitting it issues the createFile request the
    // reply below is addressed to.
    let createRequestId = "";
    window.addEventListener(
      "linkedContent:createFile",
      ((event: CustomEvent) => {
        createRequestId = event.detail.requestId;
      }) as EventListener,
      { once: true },
    );
    const card = editor.view.dom.querySelector<HTMLElement>(".ui-embed-card")!;
    expect(card.dataset.state).toBe("empty");
    card.querySelector<HTMLButtonElement>(".ui-empty-state button")!.click();
    await submitFileName("SOME_FILE.csv");
    expect(createRequestId).toBeTruthy();

    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.LINKED_FILE_CREATED,
          requestId: createRequestId,
          filePath: "./SOME_FILE.csv",
        },
      }),
    );

    const json = editor.getJSON();
    const node = json.content?.find(
      (n: any) => n.type === "linkedContentTable",
    );
    expect(node?.attrs?.filePath).toBe("./SOME_FILE.csv");
    expect(node?.attrs?.mode).toBe("external");

    const fileChip = editor.view.dom.querySelector(".linked-content-file-chip");
    expect(fileChip?.textContent).toBe("SOME_FILE.csv");
    editor.destroy();
  });

  it("⋯ Rename file… asks for the new path and asks the host to rename", async () => {
    const editor = makeEditor();
    editor.commands.insertContent({
      type: "linkedContentTable",
      attrs: {
        format: "spreadsheet",
        mode: "external",
        filePath: "./sheet.csv",
        name: "sheet",
      },
    });
    const renames: unknown[] = [];
    const onRename = ((e: CustomEvent) => {
      renames.push(e.detail);
    }) as EventListener;
    window.addEventListener("linkedContent:renameFile", onRename);
    openMore(editor.view.dom as HTMLElement);
    menuItem("rename-file").click();
    expect(
      document.querySelector<HTMLInputElement>("#linked-content-filename-input")
        ?.value,
    ).toBe("./sheet.csv");
    await submitFileName("./budget.csv");
    window.removeEventListener("linkedContent:renameFile", onRename);
    expect(renames).toEqual([
      { oldPath: "./sheet.csv", newPath: "./budget.csv", docPath: "" },
    ]);
    editor.destroy();
  });

  it("keeps the card's toolbar and state buttons away from ProseMirror", () => {
    const editor = makeEditor();
    editor.commands.insertContent({
      type: "linkedContentTable",
      attrs: {
        format: "spreadsheet",
        mode: "external",
        filePath: null,
        name: null,
      },
    });
    const dom = editor.view.dom;
    const button = dom.querySelector<HTMLElement>(
      ".ui-embed-card-body button",
    )!;
    const toolbar = dom.querySelector<HTMLElement>(
      '.ui-embed-card-chrome [data-action="open"]',
    )!;
    expect(isLinkedContentControl(button)).toBe(true);
    expect(isLinkedContentControl(toolbar)).toBe(true);
    expect(
      isLinkedContentControl(dom.querySelector<HTMLElement>(".ui-empty-state")),
    ).toBe(false);
    editor.destroy();
  });

  it("follows the file to its new path after LINKED_FILE_RENAMED instead of pointing at the deleted old one", () => {
    const editor = makeEditor();
    editor.commands.insertContent({
      type: "linkedContentTable",
      attrs: {
        format: "spreadsheet",
        mode: "external",
        filePath: "./README-spreadsheet-1.xlsx",
        name: "sheet",
      },
    });

    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.LINKED_FILE_RENAMED,
          oldPath: "./README-spreadsheet-1.xlsx",
          newPath: "./budget.xlsx",
        },
      }),
    );

    const json = editor.getJSON();
    const node = json.content?.find(
      (n: any) => n.type === "linkedContentTable",
    );
    expect(node?.attrs?.filePath).toBe("./budget.xlsx");

    const fileChip = editor.view.dom.querySelector(".linked-content-file-chip");
    expect(fileChip?.textContent).toBe("budget.xlsx");

    // A rename for a different (unrelated) file must not touch this node.
    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.LINKED_FILE_RENAMED,
          oldPath: "./unrelated.xlsx",
          newPath: "./should-not-apply.xlsx",
        },
      }),
    );
    const jsonAfter = editor.getJSON();
    const unaffected = jsonAfter.content?.find(
      (n: any) => n.type === "linkedContentTable",
    );
    expect(unaffected?.attrs?.filePath).toBe("./budget.xlsx");
    editor.destroy();
  });

  it("stages panel edits and writes them only from ⋯ Save linked file", () => {
    let readRequestId = "";
    window.addEventListener(
      "linkedContent:readFile",
      ((event: CustomEvent) => {
        readRequestId = event.detail.requestId;
      }) as EventListener,
      { once: true },
    );
    const editor = makeEditor();
    editor.commands.insertContent({
      type: "linkedContentTable",
      attrs: {
        format: "spreadsheet",
        mode: "external",
        filePath: "./sheet.csv",
        name: "sheet",
      },
    });

    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.LINKED_FILE_READ,
          filePath: "./sheet.csv",
          content: "Item,Total\nWidget,30",
          requestId: readRequestId,
        },
      }),
    );
    expect(editor.view.dom.textContent).toContain("Widget");

    let capturedRequestId: string | null = null;
    window.addEventListener("diagram:open-spreadsheet", ((e: CustomEvent) => {
      capturedRequestId = e.detail.requestId;
    }) as EventListener);

    const openButton = editor.view.dom.querySelector(
      '[data-action="open"]',
    ) as HTMLButtonElement;
    openButton.click();
    expect(capturedRequestId).not.toBeNull();

    const writeEvents: Array<{
      filePath: string;
      content: string;
      requestId: string;
    }> = [];
    window.addEventListener("linkedContent:writeFile", ((e: CustomEvent) => {
      writeEvents.push(e.detail);
    }) as EventListener);

    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.SPREADSHEET_SAVED,
          requestId: capturedRequestId,
          csv: "Item,Total\nGizmo,99",
          meta: null,
        },
      }),
    );

    expect(editor.view.dom.textContent).toContain("Gizmo");
    expect(editor.view.dom.textContent).not.toContain("Widget");
    expect(writeEvents).toHaveLength(0);

    const root = editor.view.dom as HTMLElement;
    expect(
      root.querySelector<HTMLElement>(".ui-embed-card-status")?.dataset.status,
    ).toBe("unsaved");
    openMore(root);
    expect(menuItem("save-file").getAttribute("aria-disabled")).not.toBe(
      "true",
    );
    menuItem("save-file").click();

    expect(writeEvents.length).toBe(1);
    expect(writeEvents[0].filePath).toBe("./sheet.csv");
    expect(writeEvents[0].content).toBe("Item,Total\nGizmo,99");
    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.LINKED_FILE_WRITE_RESULT,
          filePath: "./sheet.csv",
          requestId: writeEvents[0].requestId,
          status: "ok",
          revision: "saved-revision",
        },
      }),
    );
    closeMenus();
    openMore(root);
    expect(menuItem("save-file").getAttribute("aria-disabled")).toBe("true");
    closeMenus();
    editor.destroy();
  });

  it("preserves a local draft and prompts when the file changes on disk", () => {
    let readRequestId = "";
    window.addEventListener(
      "linkedContent:readFile",
      ((event: CustomEvent) => {
        readRequestId = event.detail.requestId;
      }) as EventListener,
      { once: true },
    );
    const editor = makeEditor();
    editor.commands.insertContent({
      type: "linkedContentTable",
      attrs: {
        format: "spreadsheet",
        mode: "external",
        filePath: "./sheet.csv",
        name: "sheet",
      },
    });
    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.LINKED_FILE_READ,
          filePath: "./sheet.csv",
          content: "original",
          requestId: readRequestId,
          revision: "rev-1",
        },
      }),
    );

    let editorRequestId = "";
    window.addEventListener(
      "diagram:open-spreadsheet",
      ((event: CustomEvent) => {
        editorRequestId = event.detail.requestId;
      }) as EventListener,
      { once: true },
    );
    (
      editor.view.dom.querySelector('[data-action="open"]') as HTMLButtonElement
    ).click();
    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.SPREADSHEET_SAVED,
          requestId: editorRequestId,
          csv: "local draft",
          meta: null,
        },
      }),
    );

    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.LINKED_FILE_CHANGED,
          filePath: "./sheet.csv",
          exists: true,
          content: "external edit",
          revision: "rev-2",
        },
      }),
    );

    expect(editor.view.dom.textContent).toContain("local draft");
    const conflict = editor.view.dom.querySelector(
      ".linked-content-conflict",
    ) as HTMLElement;
    expect(conflict.style.display).toBe("");

    let overwrite: CustomEvent | undefined;
    window.addEventListener(
      "linkedContent:writeFile",
      ((event: CustomEvent) => {
        overwrite = event;
      }) as EventListener,
      { once: true },
    );
    (
      conflict.querySelector('[data-action="overwrite"]') as HTMLButtonElement
    ).click();
    expect(overwrite?.detail).toEqual(
      expect.objectContaining({ overwrite: true, content: "local draft" }),
    );
    editor.destroy();
  });
});

describe("LinkedContentTableNode — markdown fence round-trip", () => {
  it("serializes an external spreadsheet as a ```spreadsheet fence with YAML path/name", () => {
    const editor = makeEditor();
    editor.commands.insertContent({
      type: "linkedContentTable",
      attrs: {
        format: "spreadsheet",
        mode: "external",
        filePath: "./budget.csv",
        name: "Budget",
      },
    });

    const markdown = editor.getMarkdown();

    expect(markdown).toContain("```spreadsheet");
    expect(markdown).toContain("path: ./budget.csv");
    expect(markdown).toContain("name: Budget");
    editor.destroy();
  });

  it("parses a ```spreadsheet fence back into filePath/name attrs", () => {
    const editor = makeEditor();
    const markdown = [
      "```spreadsheet",
      "path: ./budget.csv",
      "name: Budget",
      "```",
      "",
    ].join("\n");

    editor.commands.setContent(markdown, { contentType: "markdown" });

    const json = editor.getJSON();
    const node = json.content?.find(
      (n: any) => n.type === "linkedContentTable",
    );
    expect(node?.attrs?.filePath).toBe("./budget.csv");
    expect(node?.attrs?.name).toBe("Budget");
    editor.destroy();
  });
});
