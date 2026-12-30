/**
 * Shared preview-first diagram file viewer shell/DNA for `.mmd`, `.d2`,
 * `.dot`, `.gv` and `.ofk`: rendered preview first, Edit source reveals the
 * editable source pane, zoom/fit and status live in the shared PanelShell
 * header, and each format supplies only a render adapter.
 */
import {
  createButton,
  createIconButton,
  createSpinner,
} from "../core/uiDomButtons";
import {
  createInlineError,
  createSelect,
  type InlineErrorAction,
} from "../core/uiDomFields";
import { createPanelShell } from "../core/uiDomPanels";
import { ZOOM_LABELS, ZOOM_STEP, formatZoom } from "../core/panelZoom";
import { onFlowThemeChange } from "../shared/flowTheme";

const SEND_DELAY_MS = 250;
const PREVIEW_DELAY_MS = 300;

export interface DiagramFileViewerInit {
  formatId: string;
  label: string;
  fileName?: string;
  text: string;
}

export interface DiagramFileProblem {
  line: number;
  message: string;
  severity?: string;
  hint?: string;
}

export interface DiagramFileError {
  message: string;
  reason?: string;
  hint?: string;
  detail?: string;
  actions?: InlineErrorAction[];
}

export interface DiagramFileRenderResult {
  ok: boolean;
  mount?: (target: HTMLElement) => void;
  error?: DiagramFileError;
  views?: string[];
  view?: string | null;
  problems?: DiagramFileProblem[];
}

export interface DiagramFileRenderContext {
  recheck: boolean;
  retry: () => void;
  checkAgain: () => void;
}

export interface DiagramFileViewerAdapter {
  render(
    source: string,
    context: DiagramFileRenderContext,
  ): Promise<DiagramFileRenderResult>;
  setView?(view: string): void;
}

export interface DiagramFileViewerOptions {
  onDocumentChanged: (text: string) => void;
}

export function mountDiagramFileViewer(
  root: HTMLElement,
  init: DiagramFileViewerInit,
  adapter: DiagramFileViewerAdapter,
  options: DiagramFileViewerOptions,
): { setText(text: string): void } {
  root.classList.add("cli-diagram-editor");
  if (init.formatId === "ofk") root.classList.add("ofk-file-editor");
  root.dataset.formatId = init.formatId;

  const status = document.createElement("span");
  status.className = "cli-diagram-status";
  const toggle = createButton({
    label: "Edit source",
    variant: "primary",
    size: "sm",
    iconStart: "edit",
    onClick: () => setEditing(!editing),
  });
  toggle.setAttribute("aria-pressed", "false");
  toggle.setAttribute("aria-label", "Edit source");
  toggle.title = "Edit source";

  const body = document.createElement("div");
  body.className = "cli-diagram-body";

  const previewPane = document.createElement("div");
  previewPane.className = "cli-diagram-preview-pane";
  const viewBar = document.createElement("div");
  viewBar.className = "cli-diagram-viewbar";
  viewBar.hidden = true;
  const problemsHost = document.createElement("div");
  problemsHost.className = "cli-diagram-problems";
  const preview = document.createElement("div");
  preview.className = "cli-diagram-preview";
  previewPane.append(viewBar, preview, problemsHost);

  const sourcePane = document.createElement("div");
  sourcePane.className = "cli-diagram-source-pane";
  sourcePane.hidden = true;
  const textarea = document.createElement("textarea");
  textarea.className = "cli-diagram-source";
  textarea.setAttribute("aria-label", `${init.label} source`);
  textarea.spellcheck = false;
  textarea.value = init.text;
  sourcePane.append(textarea);

  body.append(previewPane, sourcePane);

  let zoom = 1;
  const zoomReadout = createButton({
    label: formatZoom(1),
    variant: "ghost",
    size: "sm",
    extraClass: "cli-diagram-zoom-readout",
    title: ZOOM_LABELS.reset,
    onClick: () => setZoom(1),
  });
  zoomReadout.setAttribute("aria-haspopup", "false");
  const zoomOut = createIconButton({
    icon: "zoom-out",
    label: ZOOM_LABELS.zoomOut,
    size: "sm",
    onClick: () => setZoom(zoom / ZOOM_STEP),
  });
  const zoomIn = createIconButton({
    icon: "zoom-in",
    label: ZOOM_LABELS.zoomIn,
    size: "sm",
    onClick: () => setZoom(zoom * ZOOM_STEP),
  });
  const fitButton = createIconButton({
    icon: "fit",
    label: ZOOM_LABELS.fit,
    size: "sm",
    onClick: () => setZoom(1),
  });
  const shell = createPanelShell({
    title: init.label,
    fileName: init.fileName,
    mark: "file-code",
    foldedOnlyMenu: true,
    items: [
      {
        id: "status",
        slot: "primary",
        node: status,
        tier: "secondary",
        rank: 1,
        menuGroup: "Status",
        label: () => status.textContent?.trim() || "Status",
        hideInMenu: true,
      },
      {
        id: "zoom.out",
        slot: "zoom",
        node: zoomOut,
        tier: "essential",
        unit: "zoom",
        menuGroup: "Zoom",
        label: ZOOM_LABELS.zoomOut,
        icon: "zoom-out",
        rank: 20,
        compact: "hide",
      },
      {
        id: "zoom.readout",
        slot: "zoom",
        node: zoomReadout,
        tier: "essential",
        unit: "zoom",
        menuGroup: "Zoom",
        label: "Reset zoom to 100%",
        rank: 20,
        compact: "min",
      },
      {
        id: "zoom.in",
        slot: "zoom",
        node: zoomIn,
        tier: "essential",
        unit: "zoom",
        menuGroup: "Zoom",
        label: ZOOM_LABELS.zoomIn,
        icon: "zoom-in",
        rank: 20,
        compact: "hide",
      },
      {
        id: "fit",
        slot: "fit",
        node: fitButton,
        tier: "standard",
        rank: 15,
        menuGroup: "Zoom",
        label: ZOOM_LABELS.fit,
        icon: "fit",
      },
      {
        id: "source.toggle",
        slot: "actions",
        node: toggle,
        tier: "standard",
        rank: 10,
        menuGroup: "Source",
        label: () => toggle.textContent?.trim() || "Edit source",
        icon: "edit",
        dropLabel: true,
        labelRank: 1,
        checked: () => toggle.getAttribute("aria-pressed") === "true",
      },
    ],
    body,
  });
  root.replaceChildren(shell.el);

  const statusWrapper = shell.el.querySelector<HTMLElement>(
    '[data-overflow-item="status"]',
  );
  const setStatus = (text: string): void => {
    status.textContent = text;
    if (statusWrapper) {
      statusWrapper.hidden = !text;
      statusWrapper.toggleAttribute("hidden", !text);
    }
    shell.refreshOverflow();
  };

  function setZoom(next: number): void {
    zoom = Math.min(4, Math.max(0.25, next));
    preview.style.setProperty("--cli-zoom", String(zoom));
    zoomReadout
      .querySelector(".ui-button-label")
      ?.replaceChildren(formatZoom(zoom));
    zoomReadout.setAttribute(
      "aria-label",
      `Reset zoom to 100%, current ${formatZoom(zoom)}`,
    );
  }
  setZoom(1);

  let editing = false;
  let renderSeq = 0;
  let sendTimer: ReturnType<typeof setTimeout> | null = null;
  let previewTimer: ReturnType<typeof setTimeout> | null = null;
  let selectedView: string | null = null;

  const setEditing = (next: boolean) => {
    editing = next;
    sourcePane.hidden = !editing;
    root.classList.toggle("is-editing-source", editing);
    toggle.setAttribute("aria-pressed", editing ? "true" : "false");
    const label = editing ? "Show preview only" : "Edit source";
    toggle.setAttribute("aria-label", label);
    toggle.title = label;
    toggle.querySelector(".ui-button-label")?.replaceChildren(label);
    if (editing) textarea.focus();
  };

  const clearProblems = () => {
    problemsHost.replaceChildren();
  };

  const renderProblems = (problems: DiagramFileProblem[] | undefined): void => {
    clearProblems();
    if (!problems || problems.length === 0) return;
    const list = document.createElement("ul");
    list.className = "ofk-problems";
    list.setAttribute("aria-label", "Diagram problems");
    for (const p of problems) {
      const li = document.createElement("li");
      li.dataset.severity = p.severity ?? "warning";
      li.textContent = `Line ${p.line}: ${p.message}${p.hint ? ` (${p.hint})` : ""}`;
      list.append(li);
    }
    problemsHost.append(list);
  };

  const showLoading = () => {
    setStatus("Rendering\u2026");
    viewBar.hidden = true;
    viewBar.replaceChildren();
    clearProblems();
    preview.replaceChildren(createSpinner({ size: "sm" }));
  };

  const showError = (
    error: DiagramFileError,
    problems?: DiagramFileProblem[],
  ): void => {
    setStatus("");
    viewBar.hidden = true;
    viewBar.replaceChildren();
    const view = document.createElement("div");
    view.className = "cli-diagram-error";
    view.appendChild(
      createInlineError({
        message: error.message,
        reason: error.reason,
        hint: error.hint,
        actions: error.actions,
      }),
    );
    if (error.detail) {
      const detail = document.createElement("pre");
      detail.className = "cli-diagram-error-detail";
      detail.textContent = error.detail;
      view.appendChild(detail);
    }
    preview.className = "cli-diagram-preview";
    preview.replaceChildren(view);
    renderProblems(problems);
  };

  const showViewPicker = (result: DiagramFileRenderResult): void => {
    viewBar.replaceChildren();
    const views = result.views ?? [];
    if (views.length <= 1) {
      viewBar.hidden = true;
      return;
    }
    const current = result.view ?? selectedView ?? views[0];
    const picker = createSelect({
      ariaLabel: "View",
      size: "sm",
      className: "ofk-view-picker",
      value: current,
      options: views.map((v) => ({ value: v, label: v })),
    });
    picker.addEventListener("change", () => {
      selectedView = picker.value;
      adapter.setView?.(picker.value);
      void render();
    });
    viewBar.append(picker);
    viewBar.hidden = false;
  };

  const showSuccess = (result: DiagramFileRenderResult, seq: number): void => {
    if (seq !== renderSeq || !result.mount) return;
    setStatus("");
    preview.className = "cli-diagram-preview";
    preview.replaceChildren();
    const wrap = document.createElement("div");
    wrap.className = "cli-diagram-render-block";
    result.mount(wrap);
    preview.append(wrap);
    renderProblems(result.problems);
    showViewPicker(result);
  };

  const render = async (options: { recheck?: boolean } = {}): Promise<void> => {
    if (!init.formatId) {
      setStatus("");
      viewBar.hidden = true;
      clearProblems();
      const view = document.createElement("div");
      view.className = "cli-diagram-error";
      view.appendChild(
        createInlineError({
          message: "Unknown diagram format",
          reason: `Flow has no renderer registered for this file (${init.label}).`,
          hint: "Open the file as text or rename it with a supported diagram extension.",
        }),
      );
      preview.replaceChildren(view);
      return;
    }
    const seq = ++renderSeq;
    showLoading();
    const result = await adapter.render(textarea.value, {
      recheck: options.recheck === true,
      retry: () => void render(),
      checkAgain: () => void render({ recheck: true }),
    });
    if (seq !== renderSeq) return;
    if (result.ok && result.mount) {
      showSuccess(result, seq);
      return;
    }
    showError(
      result.error ?? {
        message: "The diagram could not be rendered",
        reason: "The renderer returned no preview.",
      },
      result.problems,
    );
  };

  const scheduleRender = () => {
    if (previewTimer) clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      previewTimer = null;
      void render();
    }, PREVIEW_DELAY_MS);
  };

  textarea.addEventListener("input", () => {
    scheduleRender();
    if (sendTimer) clearTimeout(sendTimer);
    sendTimer = setTimeout(() => {
      sendTimer = null;
      options.onDocumentChanged(textarea.value);
    }, SEND_DELAY_MS);
  });

  void render();
  onFlowThemeChange(() => {
    void render();
  });
  return {
    setText(text: string) {
      if (sendTimer || text === textarea.value) return;
      textarea.value = text;
      void render();
    },
  };
}
