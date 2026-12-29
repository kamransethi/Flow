/**
 * Preview-first custom editor for diagram files (.mmd, .d2, .dot, .gv): the
 * rendered preview opens first; Edit source reveals the editable source pane
 * beside it. The host's TextDocument is the source of truth. Mermaid renders
 * in the webview from the bundled runtime; CLI diagrams render on the host.
 */

import "../shared/layers.css";
import "../extensions/cliDiagram.css";
import "./cli-diagram-panel.css";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import type {
  CliDiagramError,
  CliDiagramRenderResult,
} from "../../shared/cliDiagramTypes";
import {
  createButton,
  createIconButton,
  createSpinner,
} from "../core/uiDomButtons";
import { createInlineError } from "../core/uiDomFields";
import { createPanelShell } from "../core/uiDomPanels";
import { ZOOM_LABELS, ZOOM_STEP, formatZoom } from "../core/panelZoom";
import {
  mountCliDiagramSvg,
  openCliDiagramDocs,
  requestCliDiagramRender,
} from "../shared/cliDiagramClient";
import { cliDiagramErrorModel } from "../shared/cliDiagramInstall";
import { renderDiagramSource } from "../diagram-viewer-panel/renderSource";
import {
  parseSvgMarkup,
  prepareForViewer,
} from "../diagram-viewer-panel/svgMarkup";
import { initFlowTheme } from "../shared/flowTheme";
import { getVscodeApi } from "../utils/vscodeApi";

const SEND_DELAY_MS = 250;
const PREVIEW_DELAY_MS = 300;

export interface CliDiagramPanelInit {
  formatId: string;
  label: string;
  fileName?: string;
  text: string;
}

export function mountCliDiagramPanel(
  root: HTMLElement,
  init: CliDiagramPanelInit,
): { setText(text: string): void } {
  root.classList.add("cli-diagram-editor");
  const status = document.createElement("span");
  status.className = "cli-diagram-status";
  const toggle = createButton({
    label: "Edit source",
    variant: "secondary",
    onClick: () => setEditing(!editing),
  });
  toggle.setAttribute("aria-pressed", "false");

  const body = document.createElement("div");
  body.className = "cli-diagram-body";

  const previewPane = document.createElement("div");
  previewPane.className = "cli-diagram-preview-pane";
  const preview = document.createElement("div");
  previewPane.append(preview);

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

  const setEditing = (next: boolean) => {
    editing = next;
    sourcePane.hidden = !editing;
    root.classList.toggle("is-editing-source", editing);
    toggle.setAttribute("aria-pressed", editing ? "true" : "false");
    toggle
      .querySelector(".ui-button-label")
      ?.replaceChildren(editing ? "Show preview only" : "Edit source");
    if (editing) textarea.focus();
  };

  const showLoading = () => {
    status.textContent = "Rendering\u2026";
    preview.replaceChildren(createSpinner({ size: "sm" }));
  };

  const showError = (error: CliDiagramError) => {
    status.textContent = "";
    const model = cliDiagramErrorModel(error, {
      onOpenDocs: () => openCliDiagramDocs(init.formatId),
      onCheckAgain: () => {
        void render({ recheck: true });
      },
      onRetryRender: () => {
        void render();
      },
    });
    const view = document.createElement("div");
    view.className = "cli-diagram-error";
    view.appendChild(createInlineError(model));
    if (model.detail) {
      const detail = document.createElement("pre");
      detail.className = "cli-diagram-error-detail";
      detail.textContent = model.detail;
      view.appendChild(detail);
    }
    preview.replaceChildren(view);
  };

  const showResult = (result: CliDiagramRenderResult, seq: number) => {
    if (seq !== renderSeq) return;
    if (!result.ok) {
      showError(result.error);
      return;
    }
    status.textContent = "";
    preview.replaceChildren();
    preview.className = "cli-diagram-preview";
    mountCliDiagramSvg(preview, result.svg);
  };

  const showMermaidSvg = (svgMarkup: string, seq: number) => {
    if (seq !== renderSeq) return;
    const svg = parseSvgMarkup(svgMarkup);
    if (!svg) {
      showError({
        code: "render-failed",
        message: "Mermaid could not render this diagram",
        reason: "The rendered output was not a readable drawing.",
        diagnostics: [],
        formatId: init.formatId,
        cliName: init.label,
      });
      return;
    }
    status.textContent = "";
    preview.replaceChildren();
    preview.className = "cli-diagram-preview";
    // Inline (not an <img> data URL) so Mermaid's foreignObject labels show;
    // parseSvgMarkup already stripped active content.
    const size = prepareForViewer(svg);
    svg.setAttribute("width", String(size.width));
    svg.setAttribute("height", String(size.height));
    svg.classList.add("cli-diagram-svg");
    const wrap = document.createElement("div");
    wrap.className = "cli-diagram-render-block";
    wrap.append(svg);
    preview.append(wrap);
  };

  const renderMermaid = async (seq: number) => {
    const outcome = await renderDiagramSource("mermaid", textarea.value);
    if (seq !== renderSeq) return;
    if (!outcome.ok) {
      showError({
        code: "render-failed",
        message: outcome.message,
        reason: outcome.reason ?? "Check the Mermaid source and try again.",
        diagnostics: [],
        formatId: init.formatId,
        cliName: init.label,
      });
      return;
    }
    showMermaidSvg(outcome.svg, seq);
  };

  const render = async (options: { recheck?: boolean } = {}) => {
    if (!init.formatId) {
      status.textContent = "";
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
    if (init.formatId === "mermaid") {
      await renderMermaid(seq);
      return;
    }
    const result = await requestCliDiagramRender(
      init.formatId,
      textarea.value,
      options,
    );
    showResult(result, seq);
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
      postTypedMessage(MessageType.CLI_DIAGRAM_DOCUMENT_CHANGED, {
        text: textarea.value,
      });
    }, SEND_DELAY_MS);
  });

  void render();
  return {
    setText(text: string) {
      if (sendTimer || text === textarea.value) return;
      textarea.value = text;
      void render();
    },
  };
}

declare global {
  interface Window {
    FLOW_CLI_DIAGRAM_INIT?: CliDiagramPanelInit;
  }
}

const init = window.FLOW_CLI_DIAGRAM_INIT;
if (init) {
  initFlowTheme(undefined);
  const api = getVscodeApi();
  if (api) window.vscode = api as NonNullable<Window["vscode"]>;
  const root = document.getElementById("root");
  if (root) {
    const panel = mountCliDiagramPanel(root, init);
    window.addEventListener("message", (event: MessageEvent) => {
      const data = event.data as { type?: string; text?: unknown } | null;
      if (
        data?.type === MessageType.CLI_DIAGRAM_DOCUMENT_UPDATE &&
        typeof data.text === "string"
      ) {
        panel.setText(data.text);
      }
    });
  }
}
