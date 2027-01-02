/**
 * Shared text-diagram workbench (spec 276 FR-012/FR-013/FR-014/FR-016/FR-020):
 * one component for inline fences and linked text files with a pan/zoom/
 * minimap preview, resizable split source pane, live preview, line problems,
 * explicit Save/Apply bar, Open source in VS Code and an accessible close
 * guard. Rendering is registry-driven (adapters + CLI seam).
 */
import { createButton, createIcon, createSpinner } from "../core/uiDomButtons";
import {
  createInlineError,
  createSelect,
  createTextarea,
  type InlineErrorAction,
} from "../core/uiDomFields";
import { createPanelShell } from "../core/uiDomPanels";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import { getFlowTheme, onFlowThemeChange } from "../shared/flowTheme";
import { cliDiagramErrorModel } from "../shared/cliDiagramInstall";
import { openCliDiagramDocs } from "../shared/cliDiagramClient";
import { createPreviewViewport } from "./viewportController";
import {
  renderWorkbenchDiagram,
  type WorkbenchRenderOutcome,
  type WorkbenchRenderProblem,
} from "./render";

const PREVIEW_DELAY_MS = 300;
const SYNC_DELAY_MS = 250;

export interface TextDiagramWorkbenchInit {
  title: string;
  fileName: string;
  formatId: string;
  label: string;
  mode: "inline" | "file";
  source: string;
  svg?: string;
  index?: number;
  revision?: string;
  view?: string | null;
}

export interface TextDiagramWorkbenchHandle {
  destroy(): void;
}

export function mountTextDiagramWorkbench(
  root: HTMLElement,
  init: TextDiagramWorkbenchInit,
): TextDiagramWorkbenchHandle {
  root.classList.add("cli-diagram-editor", "text-diagram-workbench");
  if (init.formatId === "ofk") root.classList.add("ofk-file-editor");
  root.dataset.formatId = init.formatId;
  root.dataset.mode = init.mode;

  const previewPane = document.createElement("div");
  previewPane.className = "cli-diagram-preview-pane diagram-viewer-preview";
  const viewBar = document.createElement("div");
  viewBar.className = "cli-diagram-viewbar";
  viewBar.hidden = true;
  const preview = createPreviewViewport();
  const problemsHost = document.createElement("div");
  problemsHost.className = "ofk-problems cli-diagram-problems";
  problemsHost.setAttribute("role", "list");
  problemsHost.setAttribute("aria-label", "Diagram problems");
  previewPane.append(viewBar, preview.viewport, preview.minimap, problemsHost);

  const sourcePane = document.createElement("div");
  sourcePane.className = "cli-diagram-source-pane diagram-viewer-source";
  const sourceHead = document.createElement("div");
  sourceHead.className = "cli-diagram-source-header";
  sourceHead.append(
    createIcon("file-code", 14),
    document.createTextNode(`${init.label} source`),
  );
  const textarea = createTextarea({
    value: init.source,
    rows: 16,
    ariaLabel: `${init.label} source`,
    className: "cli-diagram-source diagram-viewer-source-editor",
  });
  textarea.spellcheck = false;
  textarea.setAttribute("autocapitalize", "off");
  sourcePane.append(sourceHead, textarea);

  const body = document.createElement("div");
  body.className = "cli-diagram-body text-workbench-body";
  body.append(sourcePane, previewPane);

  const status = document.createElement("span");
  status.className = "text-workbench-status cli-diagram-status";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  status.setAttribute("aria-atomic", "true");
  const errorHost = document.createElement("div");
  errorHost.className = "text-workbench-error";
  errorHost.setAttribute("role", "alert");
  const saveLabel = init.mode === "inline" ? "Apply to note" : "Save";
  const saveButton = createButton({
    label: saveLabel,
    variant: "primary",
    size: "sm",
    iconStart: "check",
    onClick: () => void save(),
  });
  const openSourceButton = createButton({
    label: "Open source in VS Code",
    variant: "secondary",
    size: "sm",
    iconStart: "go-to-file",
    onClick: () => postTypedMessage(MessageType.TEXT_DIAGRAM_OPEN_SOURCE, {}),
  });
  const saveBar = document.createElement("div");
  saveBar.className = "text-workbench-savebar";
  saveBar.append(status, errorHost, openSourceButton, saveButton);

  const main = document.createElement("div");
  main.className = "text-workbench-main";
  main.append(body, saveBar);

  const shell = createPanelShell({
    title: init.title,
    fileName: init.fileName,
    mark: "file-code",
    foldedOnlyMenu: true,
    items: [
      ...preview.items,
      {
        id: "source.open",
        slot: "actions",
        node: openSourceButton,
        tier: "standard",
        rank: 10,
        menuGroup: "Source",
        label: "Open source in VS Code",
        icon: "go-to-file",
        dropLabel: true,
        labelRank: 1,
      },
    ],
    body: main,
  });
  root.replaceChildren(shell.el);

  let savedText = init.source;
  let savedRevision = init.revision;
  const closeGuard = createCloseGuard();
  root.append(closeGuard.el);

  let dirty = false;
  let saving = false;
  let pendingSave:
    | ((result: {
        ok: boolean;
        revision?: string;
        savedText?: string;
        error?: string;
        conflict?: boolean;
      }) => void)
    | null = null;
  let selectedView: string | null = init.view ?? null;
  let renderSeq = 0;
  let previewTimer: ReturnType<typeof setTimeout> | null = null;
  let syncTimer: ReturnType<typeof setTimeout> | null = null;
  let renderProblems: WorkbenchRenderProblem[] = [];
  const themeChangeOff = onFlowThemeChange(() => void render());

  function setStatus(
    next: string,
    state: "clean" | "dirty" | "saving" | "error",
  ): void {
    status.textContent = next;
    status.dataset.state = state;
  }

  function setDirty(next: boolean): void {
    dirty = next;
    if (saving) return;
    setStatus(next ? "Unsaved changes" : "Saved", next ? "dirty" : "clean");
    saveButton.disabled = !next;
  }

  function showErrorCard(
    message: string,
    reason?: string,
    hint?: string,
    detail?: string,
    actions?: InlineErrorAction[],
  ): void {
    const wrap = document.createElement("div");
    wrap.className = "cli-diagram-error";
    wrap.append(createInlineError({ message, reason, hint, actions }));
    if (detail) {
      const pre = document.createElement("pre");
      pre.className = "cli-diagram-error-detail";
      pre.textContent = detail;
      wrap.append(pre);
    }
    preview.clear();
    preview.previewHost.replaceChildren(wrap);
    showProblems(renderProblems);
    shell.refreshOverflow();
  }

  function showProblems(
    problems: readonly WorkbenchRenderProblem[] | undefined,
  ): void {
    problemsHost.replaceChildren();
    if (!problems || problems.length === 0) return;
    const list = document.createElement("ul");
    list.className = "ofk-problems";
    list.setAttribute("aria-label", "Diagram problems");
    for (const problem of problems) {
      const li = document.createElement("li");
      li.dataset.severity = problem.severity ?? "warning";
      li.textContent = `${
        problem.line ? `Line ${problem.line}: ` : ""
      }${problem.message}${problem.hint ? ` (${problem.hint})` : ""}`;
      list.append(li);
    }
    problemsHost.append(list);
  }

  function showViewPicker(
    views: readonly string[] | undefined,
    current?: string | null,
  ): void {
    viewBar.replaceChildren();
    if (!views || views.length <= 1) {
      viewBar.hidden = true;
      return;
    }
    const value = current ?? selectedView ?? views[0];
    const picker = createSelect({
      ariaLabel: "View",
      size: "sm",
      className: "ofk-view-picker",
      value,
      options: views.map((view) => ({ value: view, label: view })),
    });
    picker.addEventListener("change", () => {
      selectedView = picker.value;
      void render();
    });
    viewBar.append(picker);
    viewBar.hidden = false;
  }

  function applyOutcome(outcome: WorkbenchRenderOutcome): void {
    if (outcome.ok) {
      renderProblems = outcome.problems ? [...outcome.problems] : [];
      if (!preview.setSvg(outcome.svg)) {
        renderProblems = [];
        showErrorCard(
          `${init.label} could not be rendered`,
          "The rendered output was not a readable drawing.",
        );
        return;
      }
      showProblems(outcome.problems);
      showViewPicker(outcome.views, outcome.view);
      shell.refreshOverflow();
      return;
    }
    renderProblems = outcome.problems ? [...outcome.problems] : [];
    const cliModel = outcome.cliError
      ? cliDiagramErrorModel(outcome.cliError, {
          onOpenDocs: () => openCliDiagramDocs(init.formatId),
          onCheckAgain: () => void render({ recheck: true }),
          onRetryRender: () => void render(),
        })
      : null;
    const actions: InlineErrorAction[] = cliModel
      ? cliModel.actions
      : [
          {
            label: "Retry",
            variant: "secondary",
            onClick: () => void render(),
          },
        ];
    showErrorCard(
      cliModel?.message ?? outcome.message,
      cliModel?.reason ?? outcome.reason,
      cliModel?.hint ?? outcome.hint,
      cliModel?.detail ?? outcome.detail,
      actions,
    );
  }

  async function render(
    options: { recheck?: boolean; allowSnapshot?: boolean } = {},
  ): Promise<void> {
    const seq = ++renderSeq;
    if (options.allowSnapshot && init.svg && textarea.value === init.source) {
      if (preview.setSvg(init.svg)) {
        showViewPicker(undefined);
        return;
      }
    }
    preview.clear();
    preview.previewHost.replaceChildren(createSpinner({ size: "sm" }));
    problemsHost.replaceChildren();
    viewBar.hidden = true;
    const outcome = await renderWorkbenchDiagram(
      init.formatId,
      textarea.value,
      {
        theme: getFlowTheme(),
        view: selectedView,
        recheck: options.recheck === true,
      },
    );
    if (seq !== renderSeq) return;
    applyOutcome(outcome);
  }

  function schedulePreview(): void {
    if (previewTimer) clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      previewTimer = null;
      void render();
    }, PREVIEW_DELAY_MS);
  }

  function scheduleSync(): void {
    if (init.mode !== "file") return;
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      syncTimer = null;
      postTypedMessage(MessageType.TEXT_DIAGRAM_CHANGED, {
        text: textarea.value,
      });
    }, SYNC_DELAY_MS);
  }

  textarea.addEventListener("input", () => {
    setDirty(textarea.value !== savedText);
    schedulePreview();
    scheduleSync();
  });

  async function save(): Promise<void> {
    if (saving) return;
    if (textarea.value === savedText && !dirty) return;
    saving = true;
    saveButton.disabled = true;
    errorHost.replaceChildren();
    setStatus("Saving\u2026", "saving");
    const text = textarea.value;
    const result = await new Promise<{
      ok: boolean;
      revision?: string;
      savedText?: string;
      error?: string;
      conflict?: boolean;
    }>((resolve) => {
      pendingSave = resolve;
      postTypedMessage(MessageType.TEXT_DIAGRAM_SAVE, {
        text,
        ...(init.mode === "file"
          ? savedRevision
            ? { expectedRevision: savedRevision }
            : {}
          : { expectedSource: savedText }),
      });
    });
    pendingSave = null;
    saving = false;
    if (result.ok) {
      savedText = result.savedText ?? text;
      if (result.revision) savedRevision = result.revision;
      setDirty(textarea.value !== savedText);
      if (!dirty) setStatus("Saved", "clean");
      return;
    }
    saveButton.disabled = false;
    setStatus(result.conflict ? "Conflict" : "Save failed", "error");
    errorHost.replaceChildren(
      createInlineError({
        message: result.conflict
          ? "The file changed on disk"
          : "The diagram was not saved",
        reason: result.error,
      }),
    );
  }

  function requestClose(): void {
    if (!dirty) return;
    closeGuard.el.hidden = false;
    closeGuard.save.focus();
  }

  function hideCloseGuard(): void {
    closeGuard.el.hidden = true;
  }

  closeGuard.save.addEventListener("click", () => {
    hideCloseGuard();
    void save();
  });
  closeGuard.discard.addEventListener("click", () => {
    hideCloseGuard();
    textarea.value = savedText;
    setDirty(false);
    if (init.mode === "file") {
      postTypedMessage(MessageType.TEXT_DIAGRAM_CHANGED, { text: savedText });
    }
    void render();
  });
  closeGuard.cancel.addEventListener("click", () => {
    hideCloseGuard();
    textarea.focus();
  });

  const onKeydown = (event: KeyboardEvent) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      void save();
      return;
    }
    if (!closeGuard.el.hidden) {
      if (event.key === "Escape") {
        event.preventDefault();
        hideCloseGuard();
        textarea.focus();
      }
      return;
    }
    if (event.key === "Escape" && dirty && event.target !== textarea) {
      event.preventDefault();
      requestClose();
    }
  };
  window.addEventListener("keydown", onKeydown);
  const onCloseRequest = () => requestClose();
  window.addEventListener("flow:request-close", onCloseRequest);
  const onBeforeUnload = (event: BeforeUnloadEvent) => {
    if (!dirty) return;
    event.preventDefault();
    requestClose();
  };
  window.addEventListener("beforeunload", onBeforeUnload);

  const onMessage = (event: MessageEvent) => {
    const data = event.data as {
      type?: string;
      text?: unknown;
      revision?: unknown;
      savedText?: unknown;
      error?: unknown;
      conflict?: unknown;
      ok?: unknown;
    } | null;
    if (!data?.type) return;
    if (data.type === MessageType.TEXT_DIAGRAM_SAVED) {
      pendingSave?.({
        ok: data.ok === true,
        ...(typeof data.revision === "string"
          ? { revision: data.revision }
          : {}),
        ...(typeof data.savedText === "string"
          ? { savedText: data.savedText }
          : {}),
        ...(typeof data.error === "string" ? { error: data.error } : {}),
        ...(data.conflict === true ? { conflict: true } : {}),
      });
      return;
    }
    if (
      data.type === MessageType.TEXT_DIAGRAM_DOCUMENT_UPDATE &&
      typeof data.text === "string"
    ) {
      if (syncTimer) {
        clearTimeout(syncTimer);
        syncTimer = null;
      }
      textarea.value = data.text;
      if (typeof data.revision === "string") {
        savedRevision = data.revision;
        savedText = data.text;
        setDirty(false);
        setStatus("Saved", "clean");
      } else {
        setDirty(data.text !== savedText);
      }
      void render();
    }
  };
  window.addEventListener("message", onMessage);

  setDirty(false);
  void render({ allowSnapshot: true });

  return {
    destroy: () => {
      renderSeq++;
      if (previewTimer) clearTimeout(previewTimer);
      if (syncTimer) clearTimeout(syncTimer);
      themeChangeOff();
      preview.destroy();
      window.removeEventListener("keydown", onKeydown);
      window.removeEventListener("flow:request-close", onCloseRequest);
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("message", onMessage);
      shell.destroy();
    },
  };
}

function createCloseGuard(): {
  el: HTMLElement;
  save: HTMLButtonElement;
  discard: HTMLButtonElement;
  cancel: HTMLButtonElement;
} {
  const el = document.createElement("div");
  el.className = "text-workbench-close-guard";
  el.hidden = true;
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-label", "Unsaved changes");
  const card = document.createElement("div");
  card.className = "text-workbench-close-card";
  const title = document.createElement("div");
  title.textContent = "Save your changes before closing?";
  const actions = document.createElement("div");
  actions.className = "text-workbench-close-actions";
  const cancel = createButton({
    label: "Cancel",
    variant: "ghost",
    size: "sm",
  });
  const discard = createButton({
    label: "Discard",
    variant: "secondary",
    size: "sm",
  });
  const save = createButton({
    label: "Save",
    variant: "primary",
    size: "sm",
  });
  actions.append(cancel, discard, save);
  card.append(title, actions);
  el.append(card);
  return { el, save, discard, cancel };
}
