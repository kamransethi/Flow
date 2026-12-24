// src/webview/extensions/LinkedContentNode.ts
import { createButton } from "../core/uiDomButtons";
import { Node, mergeAttributes } from "@tiptap/core";
import { contentRendererRegistry } from "./contentRenderers";
import { createRendererCard } from "./contentRenderers/rendererCard";
import { linkedDiagramIndex } from "./textDiagramCard";
import type { ExternalRenderContext } from "./contentRenderers/types";
import { MessageType } from "../../shared/messageTypes";
import { emitExtensionEvent } from "../core/extensionEventBus";
import { DialogSystem } from "../core/dialogSystem";
import { embedExportName } from "../core/embedExport";
import { attachLinkDropHint } from "./linkedContentDropHint";
import {
  disposeEmbedCards,
  type EmbedCardAction,
  type EmbedCardHandle,
  type EmbedType,
} from "../core/uiDomEmbedCard";
import {
  observeExternalResource,
  reloadExternalResource,
  type ExternalResourceSnapshot,
} from "../core/externalResourceBroker";
import {
  discardExternalDraft,
  getExternalDraft,
  markExternalDraftConflict,
  saveExternalDraft,
  stageExternalDraft,
  subscribeExternalDraft,
  unregisterExternalDraft,
  updateExternalDraftRevision,
  type ExternalDraftPayload,
  type ExternalDraftState,
} from "../core/pendingExternalWrites";
import * as yaml from "js-yaml";
export function buildLinkedContentFilename(
  docName: string,
  format: string,
  index: number,
): string {
  const renderer = contentRendererRegistry.get(format);
  const ext = renderer?.fileExtension ?? `.${format}`;
  return `${docName}-${format}-${index + 1}${ext}`;
}
/**
 * Controls the block's own UI handles: the title row, the card's toolbar
 * and menus, buttons in a card state (Open editor, Try again…) and the
 * conflict bar. ProseMirror must leave their events alone, and a click on
 * them neither selects the node nor opens the editor.
 */
const CONTROL_SELECTOR =
  ".drawing-block-header, .ui-embed-card-chrome, .ui-embed-card-body button, .linked-content-conflict";
export function isLinkedContentControl(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest(CONTROL_SELECTOR));
}
/** The empty-state codicon per embed (content review 7.4 labels and icons). */
const EMPTY_ICON: Partial<Record<EmbedType, string>> = {
  drawing: "edit",
  bpmn: "git-merge",
  dmn: "type-hierarchy",
  form: "symbol-structure",
  spreadsheet: "symbol-numeric",
  ofk: "type-hierarchy",
};

function embedTypeOf(format: string): EmbedType {
  return format in EMPTY_ICON ? (format as EmbedType) : "drawing";
}

function documentName(): string {
  const fsPath = window.__editorDocumentFsPath;
  return fsPath
    ? (fsPath.split(/[/\\]/).pop() ?? "document").replace(/\.md$/i, "")
    : "document";
}

/**
 * The card's "file not found" state (content review 7.4): a warning row with
 * the path as text (document content, never markup), Locate file (point the
 * block at another path) and Try again.
 */
export function showMissingFileState(
  card: EmbedCardHandle,
  filePath: string,
  onRetry: () => void,
  onLocate?: () => void,
): void {
  card.showMissing({
    path: filePath,
    actions: [
      ...(onLocate
        ? [{ id: "locate", label: "Locate file\u2026", onSelect: onLocate }]
        : []),
      { id: "retry", label: "Try again", onSelect: onRetry },
    ],
  });
}

/** Asks for a linked file name; resolves the trimmed name or null. */
async function promptFileName(o: {
  title: string;
  primary: string;
  value: string;
}): Promise<string | null> {
  const values = await DialogSystem.form({
    title: o.title,
    primary: o.primary,
    size: "sm",
    fields: [
      {
        name: "filename",
        label: "File name",
        value: o.value,
        id: "linked-content-filename-input",
        hint: "Relative to this document",
        autocomplete: "off",
      },
    ],
    validate: (v) =>
      v.filename?.trim() ? null : { filename: "Enter a file name" },
  });
  const name = values?.filename?.trim();
  return name ? name : null;
}

// Table-content formats (spreadsheet) get a second, sibling node type —
// linkedContentTable — instead of a variant content expression on
// linkedContent, purely for markdown (de)serialization purposes: it stores
// its external file link as a `path`/`name` YAML fence rather than the
// `[name](path)` link form other external formats use. Both node types are
// always-empty leaves rendered as a static, read-only preview built from the
// linked file's content, and share the exact same NodeView implementation
// (addSharedNodeView below).
function addSharedNodeView() {
  return ({ node, getPos, editor }: any) => {
    const { format, mode } = node.attrs as { format: string; mode: string };
    const renderer = contentRendererRegistry.get(format);
    const requiresExternal = Boolean(renderer?.requiresExternal);

    // True when an event originated inside DOM this renderer owns (e.g. an
    // embedded live widget) and wants ProseMirror to leave alone.
    function isInsideRendererLiveRegion(target: EventTarget | null): boolean {
      const selector = renderer?.liveRegionSelector;
      return Boolean(
        selector && target instanceof HTMLElement && target.closest(selector),
      );
    }

    const label =
      renderer?.label ?? format.charAt(0).toUpperCase() + format.slice(1);

    const container = document.createElement("div");
    container.classList.add("drawing-block-wrapper");
    container.setAttribute("data-format", format);

    // Title row: what the block is and, in file mode, which file. Actions
    // (Open editor, Copy, Export, ⋯) live on the embed card below.
    const header = document.createElement("div");
    header.classList.add("drawing-block-header");
    const title = document.createElement("div");
    title.classList.add("drawing-block-title");
    const formatLabel = document.createElement("span");
    formatLabel.classList.add("linked-content-format-label");
    formatLabel.textContent = label;
    const titleSep = document.createElement("span");
    titleSep.classList.add("linked-content-title-sep");
    titleSep.textContent = "/";
    const fileChip = document.createElement("span");
    fileChip.classList.add("linked-content-file-chip");
    title.append(formatLabel, titleSep, fileChip);
    header.appendChild(title);

    const preview = document.createElement("div");
    preview.classList.add("drawing-block-preview");

    const tooltip = document.createElement("div");
    tooltip.classList.add("drawing-block-tooltip");

    const conflictActions = document.createElement("div");
    conflictActions.classList.add("linked-content-conflict");
    conflictActions.setAttribute("role", "alert");
    conflictActions.setAttribute("aria-live", "polite");
    conflictActions.style.display = "none";
    const conflictText = document.createElement("span");
    conflictText.textContent = "The external file changed on disk.";
    const conflictButton = (action: string, text: string) => {
      const btn = createButton({
        label: text,
        variant: "secondary",
        size: "sm",
      });
      btn.dataset.action = action;
      return btn;
    };
    conflictActions.append(
      conflictText,
      conflictButton("overwrite", "Overwrite"),
      conflictButton("reload", "Reload"),
      conflictButton("cancel", "Cancel"),
    );

    container.append(header, conflictActions, preview, tooltip);

    // ── State ────────────────────────────────────────────────────────────────
    let currentContent = node.textContent;
    let currentMode = mode as "inline" | "external";
    let currentFilePath = node.attrs.filePath as string | null;
    let currentName = node.attrs.name as string | null;
    let cachedExternalContent: string | null = null;
    let cachedInlinePreview: string | null = null;
    let pendingRequestId: string | null = null;
    let pendingPreviewRequestId: string | null = null;
    let pendingCreateRequestId: string | null = null;
    function invalidateInlinePreview() {
      cachedInlinePreview = null;
      pendingPreviewRequestId = null;
    }
    let fileDialogOpen = false;
    let selected = false;
    let draftState: ExternalDraftState = "clean";
    const draftId = `linked-draft-${Math.random().toString(36).slice(2, 10)}`;
    let currentRevision: string | undefined;
    let disposeResourceSubscription: (() => void) | null = null;
    let connectedFilePath: string | null = null;

    // ── UI helpers ───────────────────────────────────────────────────────────
    function updateFilenameDisplay() {
      const isExternal = currentMode === "external";
      container.dataset.mode = currentMode;
      const showFile = isExternal && Boolean(currentFilePath);
      titleSep.hidden = !showFile;
      fileChip.hidden = !showFile;
      if (showFile && currentFilePath) {
        fileChip.textContent =
          currentFilePath.split(/[/\\]/).pop() ?? currentFilePath;
        fileChip.title = currentFilePath;
      }
    }

    function hasLinkedFile(): boolean {
      return currentMode === "external" && Boolean(currentFilePath);
    }

    /** The container's ⋯ entries: storage mode, rename, save the file. */
    function containerActions(): EmbedCardAction[] {
      const actions: EmbedCardAction[] = [];
      if (!requiresExternal && currentMode === "inline") {
        actions.push({
          id: "store-file",
          label: "Save to a file…",
          icon: "new-file",
          onSelect: () => void askFileName("externalize"),
        });
      }
      if (!requiresExternal && hasLinkedFile()) {
        actions.push({
          id: "store-inline",
          label: "Store in this document",
          icon: "file-code",
          onSelect: () => {
            if (currentFilePath) {
              emitExtensionEvent("linkedContent:checkRefs", {
                filePath: currentFilePath,
              });
            }
          },
        });
      }
      if (requiresExternal && !currentFilePath) {
        actions.push({
          id: "store-file",
          label: "Create file…",
          icon: "new-file",
          onSelect: () => void askFileName("externalize"),
        });
      }
      if (hasLinkedFile()) {
        const unsaved = draftState !== "clean" && draftState !== "saving";
        actions.push(
          {
            id: "rename-file",
            label: "Rename file…",
            icon: "edit",
            onSelect: () => void askFileName("rename"),
          },
          {
            id: "save-file",
            label: "Save linked file",
            icon: "save",
            disabled: !unsaved,
            disabledReason:
              draftState === "saving"
                ? "Saving the linked file…"
                : "The linked file has no unsaved changes",
            onSelect: () => void saveExternalDraft(draftId),
          },
        );
      }
      return actions;
    }
    function renderContext(): ExternalRenderContext {
      return {
        draftId,
        revision: currentRevision,
        diagramIndex: linkedDiagramIndex(editor, getPos),
        openEditor,
        moreActions: containerActions,
        exportName:
          currentMode === "external"
            ? embedExportName(currentFilePath, `${documentName()}-${format}`)
            : `${documentName()}-${format}`,
      };
    }

    /** Replaces the preview, releasing what the previous one owned. */
    function setPreview(content: HTMLElement) {
      renderer?.disposePreview?.(preview);
      disposeEmbedCards(preview);
      preview.replaceChildren(content);
      content.classList.toggle("highlighted", selected);
    }

    /** A card for the container's own states (loading, empty, missing…). */
    function stateCard(): EmbedCardHandle {
      const card = createRendererCard({
        type: embedTypeOf(format),
        label,
        openEditorLabel: "Open editor",
        context: renderContext(),
      });
      setPreview(card.root);
      return card;
    }

    function showLoadingState() {
      stateCard().showLoading(`Loading ${label.toLowerCase()}…`);
    }

    function showNoFileState() {
      stateCard().showEmpty({
        icon: "new-file",
        title: "No file yet",
        action: {
          label: "Create file…",
          onClick: () => void askFileName("externalize"),
        },
      });
    }

    function updateSaveState(state: ExternalDraftState) {
      draftState = state;
      conflictActions.style.display = state === "conflict" ? "" : "none";
    }

    function stageExternalContent(content: string) {
      if (!currentFilePath) return;
      const payload: ExternalDraftPayload = renderer?.buildDraftPayload
        ? renderer.buildDraftPayload(content, currentFilePath)
        : {
            kind: "text",
            content: renderer
              ? renderer.serializeContent(renderer.parseContent(content))
              : content,
          };
      stageExternalDraft(draftId, {
        filePath: currentFilePath,
        payload,
        revision: currentRevision,
      });
    }

    function handleResourceSnapshot(snapshot: ExternalResourceSnapshot) {
      if (snapshot.state === "deferred" || snapshot.state === "loading") {
        if (cachedExternalContent === null) showLoadingState();
        return;
      }
      if (snapshot.state === "missing") {
        showMissingFile();
        return;
      }
      if (snapshot.state === "error") {
        stateCard().showError({
          message: "Linked file unavailable",
          reason: currentFilePath ?? undefined,
          onRetry: () => {
            if (currentFilePath) reloadExternalResource(currentFilePath);
          },
          retryLabel: "Try again",
        });
        return;
      }
      if (snapshot.state !== "ready") return;
      const draft = getExternalDraft(draftId);
      if (
        cachedExternalContent !== null &&
        currentRevision &&
        snapshot.revision &&
        snapshot.revision !== currentRevision &&
        draft &&
        draft.state !== "clean"
      ) {
        markExternalDraftConflict(draftId, snapshot.revision);
        return;
      }
      // An acknowledged self-write updates the draft revision first. Ignore
      // the matching watcher echo so a live grid keeps focus and selection.
      if (
        cachedExternalContent !== null &&
        snapshot.revision &&
        snapshot.revision === currentRevision
      ) {
        return;
      }
      cachedExternalContent = snapshot.content ?? "";
      currentRevision = snapshot.revision;
      updateExternalDraftRevision(draftId, currentRevision);
      renderPreview();
      requestDerivedPreviewIfNeeded(cachedExternalContent);
    }

    function connectExternalResource() {
      if (
        disposeResourceSubscription &&
        connectedFilePath === currentFilePath
      ) {
        return;
      }
      disposeResourceSubscription?.();
      disposeResourceSubscription = null;
      connectedFilePath = null;
      if (currentMode !== "external" || !currentFilePath) return;
      showLoadingState();
      connectedFilePath = currentFilePath;
      disposeResourceSubscription = observeExternalResource(
        container,
        currentFilePath,
        handleResourceSnapshot,
      );
    }

    /** "Save to a file…" / "Create file…" and "Rename file…" (a dialog). */
    async function askFileName(kind: "externalize" | "rename") {
      if (fileDialogOpen) return;
      fileDialogOpen = true;
      let value: string | null;
      try {
        value = await promptFileName(
          kind === "externalize"
            ? {
                title: `Save ${label.toLowerCase()} to a file`,
                primary: "Save to file",
                value: buildLinkedContentFilename(documentName(), format, 0),
              }
            : {
                title: "Rename linked file",
                primary: "Rename",
                value: currentFilePath ?? "",
              },
        );
      } finally {
        fileDialogOpen = false;
      }
      if (!value) return;
      if (kind === "externalize") {
        currentName = value;
        pendingCreateRequestId = `create-${Math.random().toString(36).slice(2, 10)}`;
        emitExtensionEvent("linkedContent:createFile", {
          docPath: "",
          filename: value,
          content: currentContent || renderer?.stub || "",
          format,
          requestId: pendingCreateRequestId,
        });
      } else if (value !== currentFilePath) {
        emitExtensionEvent("linkedContent:renameFile", {
          oldPath: currentFilePath,
          newPath: value,
          docPath: "",
        });
      }
    }

    /** Replaces the node with an inline copy of the linked file's content. */
    function storeInline() {
      const pos = getPos();
      if (typeof pos !== "number" || cachedExternalContent === null) return;
      const { state, dispatch } = editor.view;
      const nodeAt = state.doc.nodeAt(pos);
      if (!nodeAt || nodeAt.type.name !== "linkedContent") return;
      const text = cachedExternalContent;
      let tr = state.tr.setNodeMarkup(pos, undefined, {
        ...nodeAt.attrs,
        mode: "inline",
        filePath: null,
        name: null,
      });
      tr = text
        ? tr.replaceWith(
            pos + 1,
            pos + 1 + nodeAt.content.size,
            state.schema.text(text),
          )
        : tr;
      dispatch(tr);
    }

    function flashMessage(text: string) {
      tooltip.textContent = text;
      tooltip.classList.add("is-message");
      setTimeout(() => {
        tooltip.classList.remove("is-message");
        tooltip.textContent = "";
      }, 3000);
    }

    // ── Core rendering ───────────────────────────────────────────────────────
    function renderPreview() {
      if (!renderer) {
        stateCard().showError({ message: `Unknown format: ${format}` });
        return;
      }
      if (requiresExternal && !currentFilePath) {
        showNoFileState();
        return;
      }
      const contentToRender =
        currentMode === "external"
          ? (cachedExternalContent ?? "")
          : (cachedInlinePreview ?? currentContent);
      if (!contentToRender.trim() && !renderer.previewOnly) {
        stateCard().showEmpty({
          icon: EMPTY_ICON[embedTypeOf(format)] ?? "edit",
          title: `Empty ${label.toLowerCase()}`,
          action: { label: "Edit", onClick: openEditor },
        });
        return;
      }
      try {
        const parsed = renderer.parseContent(contentToRender);
        // A renderer that owns resources (the live IronCalc spreadsheet owns
        // a wasm model and save timer) tears them down in setPreview first.
        renderer.disposePreview?.(preview);
        disposeEmbedCards(preview);
        setPreview(
          renderer.renderPreview(parsed, currentFilePath, renderContext()),
        );
        requestDerivedPreviewIfNeeded(contentToRender);
      } catch {
        stateCard().showError({
          message: "Preview unavailable",
          reason: "The content could not be read.",
          onRetry: openEditor,
          retryLabel: "Open editor",
        });
      }
    }

    function openEditor() {
      if (!renderer) return;
      const requestId = `${format}-${Math.random().toString(36).slice(2, 10)}`;
      pendingRequestId = requestId;
      const contentToEdit =
        currentMode === "external"
          ? (cachedExternalContent ?? renderer.stub)
          : currentContent || renderer.stub;
      renderer.openEditor(
        renderer.parseContent(contentToEdit),
        requestId,
        currentFilePath,
      );
    }

    // Requests a renderer's derived-preview asset (e.g. BPMN's cached SVG,
    // Excalidraw's __svgPreview) if it declares one via ContentRenderer.derivedPreview
    // and doesn't already have a fresh one embedded. A no-op for renderers that
    // don't declare derivedPreview.
    function requestDerivedPreviewIfNeeded(content: string) {
      const spec = renderer?.derivedPreview;
      if (!spec) return;
      if (!content.trim()) return;
      if (pendingPreviewRequestId) return;
      if (currentMode === "inline" && cachedInlinePreview !== null) return;
      if (spec.hasEmbeddedAsset(content)) return;
      const previewRequestId = `${format}-preview-${Math.random().toString(36).slice(2, 10)}`;
      pendingPreviewRequestId = previewRequestId;
      emitExtensionEvent(
        spec.requestEvent,
        spec.buildRequest(content, previewRequestId),
      );
    }

    function showMissingFile() {
      showMissingFileState(
        stateCard(),
        currentFilePath ?? "",
        () => {
          if (currentFilePath) reloadExternalResource(currentFilePath);
        },
        () => void locateFile(),
      );
    }

    /** Points the block at another file (the link changes, no file is moved). */
    async function locateFile() {
      if (fileDialogOpen) return;
      fileDialogOpen = true;
      let value: string | null;
      try {
        value = await promptFileName({
          title: "Locate linked file",
          primary: "Use this file",
          value: currentFilePath ?? "",
        });
      } finally {
        fileDialogOpen = false;
      }
      if (!value || value === currentFilePath) return;
      const pos = getPos();
      if (typeof pos !== "number") return;
      const { state, dispatch } = editor.view;
      const nodeAt = state.doc.nodeAt(pos);
      if (!nodeAt) return;
      dispatch(
        state.tr.setNodeMarkup(pos, undefined, {
          ...nodeAt.attrs,
          filePath: value,
        }),
      );
    }

    // ── Message handler ──────────────────────────────────────────────────────
    const onMessage = (event: MessageEvent) => {
      const msg = event.data as Record<string, unknown>;
      if (!msg?.type) return;

      if (
        renderer &&
        msg.type === renderer.onSaved &&
        msg.requestId === pendingRequestId
      ) {
        pendingRequestId = null;
        const newContent = renderer.extractSavedContent(msg);
        if (currentMode === "external" && currentFilePath) {
          cachedExternalContent = newContent;
          stageExternalContent(newContent);
          renderPreview();
        } else {
          const pos = getPos();
          if (typeof pos !== "number") return;
          const { state, dispatch } = editor.view;
          const nodeAt = state.doc.nodeAt(pos);
          if (!nodeAt) return;
          const tr = state.tr;
          if (newContent) {
            tr.replaceWith(
              pos + 1,
              pos + 1 + nodeAt.content.size,
              state.schema.text(newContent),
            );
          } else {
            tr.delete(pos + 1, pos + 1 + nodeAt.content.size);
          }
          dispatch(tr);
          currentContent = newContent;
          cachedInlinePreview = null;
          renderPreview();
        }
      }

      if (
        renderer?.derivedPreview &&
        msg.type === renderer.derivedPreview.generatedMessageType &&
        msg.requestId === pendingPreviewRequestId
      ) {
        pendingPreviewRequestId = null;
        const asset = renderer.derivedPreview.extractAsset(msg);
        const contentToUpdate =
          currentMode === "external"
            ? (cachedExternalContent ?? "")
            : currentContent;
        if (asset && contentToUpdate) {
          const updated = renderer.derivedPreview.applyAsset(
            contentToUpdate,
            asset,
          );
          if (currentMode === "external" && currentFilePath) {
            // A cached preview, not an edit: staging it dirtied the doc on open.
            cachedExternalContent = updated;
          } else {
            cachedInlinePreview = updated;
          }
          renderPreview();
        }
      }

      if (
        msg.type === MessageType.LINKED_FILE_CREATED &&
        // Only the node that asked for this file may adopt it. Other
        // createFile callers exist (the Mermaid→Drawing backup writes a
        // .mmd no node owns), and a document can hold several inline
        // nodes — an unaddressed reply would be claimed by the wrong one.
        msg.requestId === pendingCreateRequestId
      ) {
        pendingCreateRequestId = null;
        currentFilePath = msg.filePath as string;
        currentMode = "external";
        cachedExternalContent = currentContent;
        const pos = getPos();
        if (typeof pos === "number") {
          const { state, dispatch } = editor.view;
          const nodeAt = state.doc.nodeAt(pos);
          if (nodeAt) {
            const newAttrs = {
              ...nodeAt.attrs,
              mode: "external",
              filePath: currentFilePath,
              name: currentName,
            };
            const tr = state.tr
              .setNodeMarkup(pos, undefined, newAttrs)
              .delete(pos + 1, pos + 1 + nodeAt.content.size);
            dispatch(tr);
          }
        }
        updateFilenameDisplay();
        // For an .xlsx, currentContent is only the text stub used when the
        // sidecar was created. Re-read the real binary workbook through the
        // host before mounting IronCalc; the generic update() path cannot do
        // this because currentFilePath was set above before its comparison.
        connectExternalResource();
      }

      // The host renamed the file this node points at (e.g. via the file
      // chip's rename input). currentFilePath must follow the file or every
      // subsequent read/write/watch call keeps targeting the now-deleted
      // old path — see submitFileInput's "rename" branch, which fires
      // RENAME_LINKED_FILE but never updates local state itself.
      if (
        msg.type === MessageType.LINKED_FILE_RENAMED &&
        msg.oldPath === currentFilePath
      ) {
        currentFilePath = msg.newPath as string;
        cachedExternalContent = null;
        currentRevision = undefined;
        const pos = getPos();
        if (typeof pos === "number") {
          const { state, dispatch } = editor.view;
          const nodeAt = state.doc.nodeAt(pos);
          if (nodeAt) {
            dispatch(
              state.tr.setNodeMarkup(pos, undefined, {
                ...nodeAt.attrs,
                filePath: currentFilePath,
              }),
            );
          }
        }
        updateFilenameDisplay();
        connectExternalResource();
      }

      if (
        msg.type === MessageType.FILE_REFERENCES_RESULT &&
        msg.filePath === currentFilePath
      ) {
        const refs = (msg.referencedBy as string[]) ?? [];
        if (refs.length > 1) {
          flashMessage(
            `Used by: ${refs.filter((r) => r !== currentFilePath).join(", ")}`,
          );
        } else if (cachedExternalContent === null) {
          flashMessage("The linked file could not be read.");
        } else {
          storeInline();
        }
      }
    };

    // ── Event wiring ─────────────────────────────────────────────────────────
    header.addEventListener("click", (e) => e.stopPropagation());
    header.addEventListener("mousedown", (e) => e.stopPropagation());
    conflictActions
      .querySelector('[data-action="overwrite"]')
      ?.addEventListener("click", () => {
        void saveExternalDraft(draftId, { overwrite: true });
      });
    conflictActions
      .querySelector('[data-action="reload"]')
      ?.addEventListener("click", () => {
        discardExternalDraft(draftId);
        updateSaveState("clean");
        if (currentFilePath) reloadExternalResource(currentFilePath);
      });
    conflictActions
      .querySelector('[data-action="cancel"]')
      ?.addEventListener("click", () => {
        conflictActions.style.display = "none";
      });
    container.addEventListener("click", (e) => {
      // Selecting the whole node would steal focus from a live spreadsheet
      // grid the user just clicked into.
      if (
        isInsideRendererLiveRegion(e.target) ||
        isLinkedContentControl(e.target)
      )
        return;
      const pos = getPos();
      if (typeof pos === "number") editor.commands.setNodeSelection(pos);
    });
    container.addEventListener("dblclick", (e) => {
      // Inside a live grid, a double-click is IronCalc's own "edit this cell",
      // not a request for the full-screen editor (that stays on the card's
      // Open editor).
      if (
        isInsideRendererLiveRegion(e.target) ||
        isLinkedContentControl(e.target)
      )
        return;
      openEditor();
    });

    // "Drop to link" while a file is dragged over a File-mode block (L5).
    const detachDropHint = attachLinkDropHint(container, {
      label: () => label,
      enabled: () => currentMode === "external",
    });

    window.addEventListener("message", onMessage);
    const unsubscribeDraft = subscribeExternalDraft(draftId, (draft) => {
      if (draft.revision) currentRevision = draft.revision;
      updateSaveState(draft.state);
    });
    updateFilenameDisplay();
    if (currentMode === "external" && currentFilePath) {
      connectExternalResource();
    } else {
      renderPreview();
      // A brand-new file-only block (Insert spreadsheet) asks for its name.
      if (requiresExternal && !currentFilePath && editor.isFocused) {
        void askFileName("externalize");
      }
    }

    return {
      dom: container,
      update: (updatedNode: any) => {
        if (
          updatedNode.type.name !== "linkedContent" &&
          updatedNode.type.name !== "linkedContentTable"
        )
          return false;
        const a = updatedNode.attrs as {
          format: string;
          mode: string;
          filePath: string | null;
          name: string | null;
        };
        if (a.filePath !== currentFilePath) {
          currentFilePath = a.filePath;
          cachedExternalContent = null;
          invalidateInlinePreview();
        }
        const nextMode = a.mode as "inline" | "external";
        if (nextMode !== currentMode) invalidateInlinePreview();
        currentMode = nextMode;
        currentName = a.name;
        if (
          currentMode === "inline" &&
          updatedNode.textContent !== currentContent
        ) {
          currentContent = updatedNode.textContent;
          invalidateInlinePreview();
        }
        updateFilenameDisplay();
        if (currentMode === "external" && currentFilePath) {
          connectExternalResource();
        } else {
          disposeResourceSubscription?.();
          disposeResourceSubscription = null;
          connectedFilePath = null;
          renderPreview();
        }
        return true;
      },
      selectNode: () => {
        selected = true;
        container.classList.add("highlighted");
        preview.firstElementChild?.classList.add("highlighted");
      },
      deselectNode: () => {
        selected = false;
        container.classList.remove("highlighted");
        preview.firstElementChild?.classList.remove("highlighted");
      },
      // Events inside the block's own chrome, and inside a live spreadsheet
      // grid, belong to that UI — ProseMirror must not treat them as document
      // editing (without this, typing in a cell moves the document selection
      // and Backspace deletes the block).
      stopEvent: (event: Event) =>
        isLinkedContentControl(event.target) ||
        isInsideRendererLiveRegion(event.target),
      destroy: () => {
        window.removeEventListener("message", onMessage);
        detachDropHint();
        disposeResourceSubscription?.();
        unsubscribeDraft();
        if (getExternalDraft(draftId)?.state === "clean") {
          unregisterExternalDraft(draftId);
        }
        renderer?.disposePreview?.(preview);
        disposeEmbedCards(preview);
      },
    };
  };
}

const sharedAttributes = {
  format: { default: null },
  mode: { default: "inline" },
  filePath: { default: null },
  name: { default: null },
  linkStyle: { default: "link" },
};

export const LinkedContentNode = Node.create({
  name: "linkedContent",
  priority: 210,
  group: "block",
  content: "text*",
  marks: "",
  code: true,
  defining: true,
  isolating: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return sharedAttributes;
  },

  parseHTML() {
    return [
      {
        tag: "pre[data-linked-content]",
        preserveWhitespace: "full",
        getAttrs: (el: HTMLElement) => ({
          format: el.getAttribute("data-format"),
          mode: el.getAttribute("data-mode") ?? "inline",
          filePath: el.getAttribute("data-file-path"),
          name: el.getAttribute("data-name"),
        }),
      },
    ];
  },

  renderHTML({ HTMLAttributes, node }) {
    return [
      "pre",
      mergeAttributes(HTMLAttributes, {
        "data-linked-content": "",
        "data-format": node.attrs.format,
        "data-mode": node.attrs.mode,
        "data-file-path": node.attrs.filePath,
        "data-name": node.attrs.name,
      }),
      ["code", {}, 0],
    ];
  },

  markdownTokenName: "code",

  parseMarkdown: (token: any, helpers: any) => {
    const lang = (token.lang || "").toLowerCase().split(/\s/)[0];
    if (token.type !== "code" || token.codeBlockStyle === "indented") return [];
    const renderer = contentRendererRegistry.get(lang);
    if (!renderer || renderer.fenceOwnedElsewhere || renderer.previewOnly) {
      return [];
    }
    // Table-content formats (spreadsheet) are handled here too, not by a
    // second competing parseMarkdown on LinkedContentTableNode — both
    // node types share markdownTokenName: "code", and @tiptap/markdown
    // dispatches a "code" token to exactly one registered handler, so a
    // second handler for the same token type would simply never run.
    if (renderer.contentType === "table") {
      let parsed: Record<string, unknown>;
      try {
        parsed = (yaml.load(token.text ?? "") as Record<string, unknown>) ?? {};
      } catch {
        parsed = {};
      }
      const { path, name } = parsed as { path?: string; name?: string };
      return helpers.createNode(
        "linkedContentTable",
        {
          format: lang,
          mode: "external",
          filePath: path ?? null,
          name: name ?? null,
        },
        [],
      );
    }
    const text = token.text ?? "";
    const content = text ? [helpers.createTextNode(text)] : [];
    return helpers.createNode(
      "linkedContent",
      { format: lang, mode: "inline" },
      content,
    );
  },

  renderMarkdown: (node: any, helpers: any) => {
    const { format, mode, filePath, name } = node.attrs as {
      format: string;
      mode: string;
      filePath: string | null;
      name: string | null;
    };
    if (mode === "external") {
      // No trailing "\n": the doc already joins blocks with a blank line.
      // External blocks are previews, so they always serialize as image
      // syntax: a standalone `[name](path)` is a plain Markdown link now.
      return `![${name ?? ""}](${filePath ?? ""})`;
    }
    const body = helpers
      .renderChildren(node.content || [], "\n")
      .replace(/\s+$/, "");
    return `\`\`\`${format}\n${body}\n\`\`\``;
  },

  addNodeView: addSharedNodeView,

  addInputRules() {
    return [];
  },
});

// Table-content sibling of LinkedContentNode (see comment above
// addSharedNodeView). Used only by formats with contentType: "table"
// (currently just spreadsheet), which are always requiresExternal — so this
// node's markdown serialization only ever needs the external link form.
// The node itself is always a content-less leaf: it renders a static,
// read-only preview built from the linked file's content rather than
// hosting an editable ProseMirror table child.
export const LinkedContentTableNode = Node.create({
  name: "linkedContentTable",
  priority: 210,
  group: "block",
  content: "",
  marks: "",
  defining: true,
  isolating: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return sharedAttributes;
  },

  parseHTML() {
    return [
      {
        tag: "div[data-linked-content-table]",
        getAttrs: (el: HTMLElement) => ({
          format: el.getAttribute("data-format"),
          mode: el.getAttribute("data-mode") ?? "external",
          filePath: el.getAttribute("data-file-path"),
          name: el.getAttribute("data-name"),
        }),
      },
    ];
  },

  renderHTML({ HTMLAttributes, node }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-linked-content-table": "",
        "data-format": node.attrs.format,
        "data-mode": node.attrs.mode,
        "data-file-path": node.attrs.filePath,
        "data-name": node.attrs.name,
      }),
      0,
    ];
  },

  renderMarkdown: (node: any) => {
    const { filePath, name } = node.attrs as {
      filePath: string | null;
      name: string | null;
    };
    const body: Record<string, unknown> = {
      path: filePath ?? "",
      name: name ?? "",
    };
    const yamlText = yaml.dump(body, { lineWidth: -1 }).trimEnd();
    return `\`\`\`spreadsheet\n${yamlText}\n\`\`\``;
  },

  // No markdownTokenName/parseMarkdown here — parsing a ```spreadsheet
  // fence into this node happens in LinkedContentNode's parseMarkdown
  // (both node types share the "code" token type, and @tiptap/markdown
  // only dispatches a token to one handler; see the comment there).

  addNodeView: addSharedNodeView,

  addInputRules() {
    return [];
  },
});

import type { TipTapPlugin } from "../core/tipTapPlugin";

export const plugin: TipTapPlugin = {
  name: "linkedContentNode",
  build(_ctx) {
    return [LinkedContentNode, LinkedContentTableNode];
  },
};
