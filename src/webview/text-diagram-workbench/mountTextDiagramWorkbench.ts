/**
 * Shared text-diagram workbench (spec 276/277): one component for inline
 * fences and linked text files with a pan/zoom/minimap preview, foldable and
 * resizable source pane, live preview, line problems, header Save/Apply and
 * Edit in IDE actions, Copy SVG, conflict reload and an accessible guard.
 */
import {
  createButton,
  createIcon,
  createIconButton,
  createSpinner,
} from "../core/uiDomButtons";
import {
  createEmptyState,
  createInlineError,
  createSelect,
  createTextarea,
  type InlineErrorAction,
} from "../core/uiDomFields";
import {
  bindSidePanelResizer,
  createPanelShell,
  type PanelShellDomItem,
} from "../core/uiDomPanels";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import { getFlowTheme, onFlowThemeChange } from "../shared/flowTheme";
import { cliDiagramErrorModel } from "../shared/cliDiagramInstall";
import { openCliDiagramDocs } from "../shared/cliDiagramClient";
import { copyToClipboard } from "../utils/clipboardUtils";
import { modSymbol } from "../utils/platform";
import { isSaveShortcut } from "../utils/shortcutKeys";
import { panelSaveTag } from "../core/panelSave";
import { createPreviewViewport } from "./viewportController";
import {
  renderWorkbenchDiagram,
  type WorkbenchRenderOutcome,
  type WorkbenchRenderProblem,
} from "./render";
const PREVIEW_DELAY_MS = 300;
const SYNC_DELAY_MS = 250;
const SOURCE_VISIBLE_KEY = "flowTextDiagramSourceVisible";
const SOURCE_ID = "text-workbench-source";
const SOURCE_MIN_WIDTH = 192;
const SOURCE_MAX_WIDTH = 640;
const FEEDBACK_MS = 1500;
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

  let sourceVisible = (() => {
    try {
      return localStorage.getItem(SOURCE_VISIBLE_KEY) !== "false";
    } catch {
      return true;
    }
  })();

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
  sourcePane.id = SOURCE_ID;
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
    placeholder: "Type diagram source\u2026",
    className: "cli-diagram-source diagram-viewer-source-editor",
  });
  textarea.spellcheck = false;
  textarea.setAttribute("autocapitalize", "off");
  sourcePane.append(sourceHead, textarea);

  const divider = document.createElement("div");
  divider.className = "text-workbench-splitter";
  divider.setAttribute("role", "separator");
  divider.setAttribute("aria-orientation", "vertical");
  divider.setAttribute("aria-label", "Resize source pane");
  divider.setAttribute("aria-valuemin", String(SOURCE_MIN_WIDTH));
  divider.setAttribute("aria-valuemax", String(SOURCE_MAX_WIDTH));
  divider.setAttribute("aria-valuenow", "320");
  divider.tabIndex = 0;

  const body = document.createElement("div");
  body.className = "cli-diagram-body text-workbench-body";
  body.append(sourcePane, divider, previewPane);

  const errorHost = document.createElement("div");
  errorHost.className = "text-workbench-error";
  errorHost.setAttribute("role", "alert");

  const saveLabel = init.mode === "inline" ? "Apply to note" : "Save";
  const saveButton = createButton({
    label: saveLabel,
    variant: "primary",
    size: "sm",
    iconStart: "check",
    title: `${saveLabel} (${modSymbol}S)`,
    onClick: () => void save(),
  });
  const editInIdeButton = createButton({
    label: "Edit in IDE",
    variant: "secondary",
    size: "sm",
    iconStart: "go-to-file",
    title: "Edit in IDE beside the workbench",
    onClick: () => void editInIde(),
  });
  const copyButton = createButton({
    label: "Copy SVG",
    variant: "secondary",
    size: "sm",
    iconStart: "copy",
    title: "Copy SVG",
    onClick: () => void copySvg(),
  });
  const copyLabel = copyButton.querySelector<HTMLElement>(".ui-button-label");
  const sourceToggle = createIconButton({
    icon: "layout-sidebar-right",
    label: "Hide source",
    size: "sm",
    pressed: true,
    onClick: () => setSourceVisible(!sourceVisible),
  });
  sourceToggle.setAttribute("aria-controls", SOURCE_ID);

  const items: PanelShellDomItem[] = [
    {
      id: "source.toggle",
      slot: "leading",
      node: sourceToggle,
      tier: "standard",
      rank: 5,
      menuGroup: "View",
      label: () => (sourceVisible ? "Hide source" : "Show source"),
      icon: "layout-sidebar-right",
    },
    ...preview.items,
    {
      id: "export.copySvg",
      slot: "export",
      node: copyButton,
      tier: "standard",
      rank: 20,
      menuGroup: "Export",
      label: "Copy SVG",
      icon: "copy",
      dropLabel: true,
      labelRank: 1,
    },
    {
      id: "source.edit",
      slot: "actions",
      node: editInIdeButton,
      tier: "standard",
      rank: 10,
      menuGroup: "Source",
      label: "Edit in IDE",
      icon: "go-to-file",
      dropLabel: true,
      labelRank: 1,
    },
    {
      id: "source.save",
      slot: "actions",
      node: saveButton,
      tier: "commit",
      menuGroup: "Source",
      label: saveLabel,
      icon: "check",
      shortcut: `${modSymbol}S`,
    },
  ];
  const main = document.createElement("div");
  main.className = "text-workbench-main";
  main.append(errorHost, body);
  const shell = createPanelShell({
    title: init.title,
    fileName: init.fileName,
    mark: "file-code",
    tag: panelSaveTag("clean"),
    foldedOnlyMenu: true,
    items,
    body: main,
  });
  const statusEl = shell.el.querySelector<HTMLElement>(".ui-panel-shell-tag");
  if (!statusEl) throw new Error("Text workbench header tag missing");
  statusEl.classList.add("text-workbench-status", "cli-diagram-status");
  statusEl.setAttribute("role", "status");
  statusEl.setAttribute("aria-live", "polite");
  statusEl.setAttribute("aria-atomic", "true");
  const status: HTMLElement = statusEl;
  root.replaceChildren(shell.el);

  const unbindSplitter = bindSidePanelResizer(divider, sourcePane, {
    side: "left",
    min: SOURCE_MIN_WIDTH,
    max: SOURCE_MAX_WIDTH,
  });
  const initialSourceWidth = Math.round(
    sourcePane.getBoundingClientRect().width,
  );
  if (initialSourceWidth > 0) {
    divider.setAttribute("aria-valuenow", String(initialSourceWidth));
  }

  let savedText = init.source;
  let savedRevision = init.revision;
  const guard = createUnsavedGuard();
  root.append(guard.el);

  let guardIntent: "close" | "edit" = "close";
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
  let copyTimer: ReturnType<typeof setTimeout> | null = null;
  let renderProblems: WorkbenchRenderProblem[] = [];
  const themeChangeOff = onFlowThemeChange(() => void render());

  function setStatus(
    next: string,
    state: "clean" | "dirty" | "saving" | "error",
  ): void {
    shell.setTag(next);
    status.dataset.state = state;
  }

  function setSourceVisible(next: boolean): void {
    sourceVisible = next;
    sourcePane.hidden = !next;
    divider.hidden = !next;
    const label = next ? "Hide source" : "Show source";
    sourceToggle.setAttribute("aria-label", label);
    sourceToggle.title = label;
    sourceToggle.setAttribute("aria-pressed", String(next));
    sourceToggle.classList.toggle("ui-icon-button-pressed", next);
    try {
      localStorage.setItem(SOURCE_VISIBLE_KEY, next ? "true" : "false");
    } catch {
      /* storage may be unavailable; the toggle still works */
    }
    shell.refreshOverflow();
  }
  setSourceVisible(sourceVisible);

  function setDirty(next: boolean): void {
    dirty = next;
    if (saving) return;
    setStatus(panelSaveTag(next ? "dirty" : "clean"), next ? "dirty" : "clean");
    saveButton.disabled = !next;
  }

  function jumpToLine(line: number): void {
    if (!sourceVisible) setSourceVisible(true);
    const lines = textarea.value.split("\n");
    const index = Math.max(0, Math.min(lines.length - 1, line - 1));
    let start = 0;
    for (let i = 0; i < index; i += 1) start += lines[i].length + 1;
    const end = start + lines[index].length;
    textarea.focus();
    textarea.setSelectionRange(start, end);
    const lineHeight =
      Number.parseFloat(getComputedStyle(textarea).lineHeight) || 18;
    textarea.scrollTop = Math.max(0, (index - 2) * lineHeight);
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
      const text = `${
        problem.line ? `Line ${problem.line}: ` : ""
      }${problem.message}${problem.hint ? ` (${problem.hint})` : ""}`;
      const line = problem.line;
      if (typeof line === "number") {
        const jump = document.createElement("button");
        jump.type = "button";
        jump.className = "ofk-problem-jump";
        jump.textContent = text;
        jump.title = `Go to line ${line}`;
        jump.addEventListener("click", () => jumpToLine(line));
        li.append(jump);
      } else {
        li.textContent = text;
      }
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
    if (outcome.empty) {
      preview.clear();
      preview.previewHost.replaceChildren(
        createEmptyState({
          icon: "file-code",
          title: "Nothing to preview yet",
          description: "Type diagram source to see a live preview.",
        }),
      );
      showProblems(undefined);
      viewBar.hidden = true;
      shell.refreshOverflow();
      return;
    }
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

  async function copySvg(): Promise<void> {
    const markup = preview.getSvgMarkup();
    if (!markup) return;
    const ok = await copyToClipboard(markup);
    if (copyTimer) clearTimeout(copyTimer);
    if (copyLabel) copyLabel.textContent = ok ? "Copied" : "Copy failed";
    copyButton.title = ok ? "SVG copied" : "Copy failed";
    copyTimer = setTimeout(() => {
      copyTimer = null;
      if (copyLabel) copyLabel.textContent = "Copy SVG";
      copyButton.title = "Copy SVG";
    }, FEEDBACK_MS);
  }

  async function save(): Promise<boolean> {
    if (saving) return false;
    if (textarea.value === savedText && !dirty) return true;
    saving = true;
    saveButton.disabled = true;
    errorHost.replaceChildren();
    setStatus(panelSaveTag("saving"), "saving");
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
      errorHost.replaceChildren();
      setDirty(textarea.value !== savedText);
      if (!dirty) setStatus(panelSaveTag("clean"), "clean");
      return true;
    }
    saveButton.disabled = false;
    const conflict = result.conflict === true;
    setStatus(panelSaveTag(conflict ? "conflict" : "error"), "error");
    errorHost.replaceChildren(
      createInlineError({
        message: conflict
          ? init.mode === "file"
            ? "The file changed on disk"
            : "The note changed since the diagram opened"
          : "The diagram was not saved",
        reason: result.error,
        ...(conflict
          ? {
              actions: [
                {
                  label:
                    init.mode === "file"
                      ? "Reload from disk"
                      : "Reload from note",
                  variant: "secondary" as const,
                  onClick: reloadSource,
                },
              ],
            }
          : {}),
      }),
    );
    return false;
  }

  function reloadSource(): void {
    errorHost.replaceChildren();
    postTypedMessage(MessageType.TEXT_DIAGRAM_RELOAD, {});
  }

  function openInIde(): void {
    setSourceVisible(false);
    postTypedMessage(MessageType.TEXT_DIAGRAM_OPEN_SOURCE, {});
  }

  async function editInIde(): Promise<void> {
    if (init.mode === "inline" && dirty) {
      requestUnsavedGuard(
        "Save your changes before opening in the IDE?",
        "edit",
      );
      return;
    }
    openInIde();
  }

  function requestUnsavedGuard(
    titleText: string,
    intent: "close" | "edit",
  ): void {
    guardIntent = intent;
    guard.title.textContent = titleText;
    const discardLabel = guard.discard.querySelector(".ui-button-label");
    if (discardLabel) {
      discardLabel.textContent = intent === "edit" ? "Revert" : "Discard";
    }
    guard.el.hidden = false;
    guard.save.focus();
  }

  function requestClose(): void {
    if (!dirty) return;
    requestUnsavedGuard("Save your changes before closing?", "close");
  }

  function hideGuard(): void {
    guard.el.hidden = true;
  }

  function revertSource(): void {
    textarea.value = savedText;
    setDirty(false);
    if (init.mode === "file") {
      postTypedMessage(MessageType.TEXT_DIAGRAM_CHANGED, { text: savedText });
    }
    void render();
  }

  guard.save.addEventListener("click", () => {
    hideGuard();
    const intent = guardIntent;
    void (async () => {
      const ok = await save();
      if (ok && intent === "edit") openInIde();
    })();
  });
  guard.discard.addEventListener("click", () => {
    hideGuard();
    const intent = guardIntent;
    revertSource();
    if (intent === "edit") openInIde();
  });
  guard.cancel.addEventListener("click", () => {
    hideGuard();
    textarea.focus();
  });

  const onKeydown = (event: KeyboardEvent) => {
    if (isSaveShortcut(event)) {
      event.preventDefault();
      void save();
      return;
    }
    if (!guard.el.hidden) {
      if (event.key === "Escape") {
        event.preventDefault();
        hideGuard();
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
      if (pendingSave) {
        pendingSave({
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
      if (data.ok !== true && typeof data.error === "string") {
        errorHost.replaceChildren(
          createInlineError({
            message: "The source could not be reloaded",
            reason: data.error,
          }),
        );
      }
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
      errorHost.replaceChildren();
      textarea.value = data.text;
      if (typeof data.revision === "string") {
        savedRevision = data.revision;
        savedText = data.text;
        setDirty(false);
        setStatus(panelSaveTag("clean"), "clean");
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
      if (copyTimer) clearTimeout(copyTimer);
      unbindSplitter();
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

function createUnsavedGuard(): {
  el: HTMLElement;
  title: HTMLElement;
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
  return { el, title, save, discard, cancel };
}
