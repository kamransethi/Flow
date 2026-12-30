/**
 * Diagram viewer tab (spec 170, widened in spec 215): one SVG snapshot with
 * native scrollbars, drag pan, wheel zoom, zoom presets, fit and a minimap.
 * Inline source diagrams can flip to an editable source pane with live preview
 * and Apply to note; linked files offer Open editor.
 */
import { createButton, createIconButton } from "../core/uiDomButtons";
import {
  openMenu,
  type MenuEntry,
  type OpenMenuHandle,
} from "../core/uiDomOverlays";
import { createPanelShell } from "../core/uiDomPanels";
import {
  createEmptyState,
  createInlineError,
  createTextarea,
} from "../core/uiDomFields";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import type { DiagramViewerKind } from "../../shared/payloads/diagramViewerPayloads";
import { cliDiagramErrorModel } from "../shared/cliDiagramInstall";
import { openCliDiagramDocs } from "../shared/cliDiagramClient";
import {
  ZOOM_PRESETS,
  ZOOM_STEP,
  clampScale,
  fitView,
  formatScale,
  isWholeVisible,
  minimapRect,
  type Size,
  type View,
} from "./viewportModel";
import { applySvgScale, parseSvgMarkup, prepareForViewer } from "./svgMarkup";
import { renderDiagramSource } from "./renderSource";

export interface DiagramViewerInit {
  title: string;
  fileName: string;
  svg: string;
  kind: DiagramViewerKind;
  index: number;
  source?: string;
  filePath?: string;
  editorLabel?: string;
}

/** Longest side of the minimap, in CSS pixels. */
const MINIMAP_MAX = 180;
const PAN_STEP = 40;
const WHEEL_ZOOM_SPEED = 0.01;
const LIVE_PREVIEW_DEBOUNCE_MS = 400;

function el(tag: string, className: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  return e;
}

export function mountDiagramViewer(
  root: HTMLElement,
  init: DiagramViewerInit,
): { destroy: () => void } {
  const editable = typeof init.source === "string";
  const linkedFile = !editable && Boolean(init.filePath);

  const stage = el("div", "diagram-viewer-stage");
  const previewPane = el("div", "diagram-viewer-preview");
  const viewport = el("div", "diagram-viewer-viewport");
  viewport.tabIndex = 0;
  viewport.setAttribute("role", "img");
  viewport.setAttribute(
    "aria-label",
    `${init.title}. Arrow keys pan, plus and minus zoom, 0 is 100%, F fits.`,
  );
  const canvas = el("div", "diagram-viewer-canvas");
  viewport.append(canvas);
  previewPane.append(viewport);
  stage.append(previewPane);

  const readout = createButton({
    label: "100%",
    variant: "ghost",
    size: "sm",
    iconEnd: "chevron-down",
    extraClass: "diagram-viewer-readout",
    title: "Zoom presets",
    onClick: () => toggleZoomMenu(),
  });
  readout.setAttribute("aria-haspopup", "menu");

  const zoomOut = createIconButton({
    icon: "zoom-out",
    label: "Zoom out",
    onClick: () => zoomCentre(1 / ZOOM_STEP),
  });
  const zoomIn = createIconButton({
    icon: "zoom-in",
    label: "Zoom in",
    onClick: () => zoomCentre(ZOOM_STEP),
  });
  const fitButton = createIconButton({
    icon: "fit",
    label: "Fit to window",
    onClick: () => fit(),
  });
  const editButton = createButton({
    label: "Edit source",
    variant: "primary",
    size: "sm",
    iconStart: "edit",
    onClick: () => enterEditMode(),
  });
  const cancelButton = createButton({
    label: "Cancel",
    variant: "ghost",
    size: "sm",
    onClick: () => cancelEdit(),
  });
  cancelButton.hidden = true;
  const applyButton = createButton({
    label: "Apply to note",
    variant: "primary",
    size: "sm",
    iconStart: "check",
    onClick: () => applyEdit(),
  });
  applyButton.hidden = true;
  const openEditorButton = createButton({
    label: init.editorLabel ?? "Open editor",
    variant: "secondary",
    size: "sm",
    iconStart: "go-to-file",
    onClick: () =>
      postTypedMessage(MessageType.OPEN_FILE_LINK, {
        path: init.filePath ?? "",
      }),
  });
  openEditorButton.hidden = true;

  const shell = createPanelShell({
    title: init.title,
    fileName: init.fileName,
    items: [
      {
        id: "zoom.out",
        slot: "zoom",
        node: zoomOut,
        tier: "essential",
        unit: "zoom",
        menuGroup: "Zoom",
        label: "Zoom out",
        icon: "zoom-out",
        rank: 20,
        compact: "hide",
      },
      {
        id: "zoom.readout",
        slot: "zoom",
        node: readout,
        tier: "essential",
        unit: "zoom",
        menuGroup: "Zoom",
        label: "Zoom presets",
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
        label: "Zoom in",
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
        label: "Fit to window",
        icon: "fit",
      },
      {
        id: "source.edit",
        slot: "actions",
        node: editButton,
        tier: "standard",
        rank: 10,
        menuGroup: "Source",
        label: "Edit source",
        icon: "edit",
        dropLabel: true,
        labelRank: 1,
      },
      {
        id: "source.cancel",
        slot: "actions",
        node: cancelButton,
        tier: "standard",
        rank: 20,
        menuGroup: "Source",
        label: "Cancel",
      },
      {
        id: "source.apply",
        slot: "actions",
        node: applyButton,
        tier: "commit",
        menuGroup: "Source",
        label: "Apply to note",
        icon: "check",
      },
      {
        id: "source.open",
        slot: "actions",
        node: openEditorButton,
        tier: "standard",
        rank: 10,
        menuGroup: "Source",
        label: () => openEditorButton.textContent?.trim() || "Open editor",
        icon: "go-to-file",
        dropLabel: true,
        labelRank: 1,
      },
    ],
    body: stage,
  });
  root.replaceChildren(shell.el);

  let svg: SVGSVGElement | null = parseSvgMarkup(init.svg);
  if (!svg) {
    viewport.replaceChildren(
      createEmptyState({
        icon: "warning",
        title: "Nothing to show",
        description: "Open the diagram again from the note.",
      }),
    );
    return { destroy: () => undefined };
  }
  let size: Size = prepareForViewer(svg);
  canvas.append(svg);

  // Minimap: a second copy of the drawing with the visible-area rectangle.
  const minimap = el("div", "diagram-viewer-minimap");
  minimap.setAttribute("aria-hidden", "true");
  const mapInner = el("div", "diagram-viewer-minimap-inner");
  const mapRect = el("div", "diagram-viewer-minimap-rect");
  minimap.append(mapInner);
  previewPane.append(minimap);
  let mapScale = 1;
  const rebuildMinimap = () => {
    if (!svg) return;
    mapScale = MINIMAP_MAX / Math.max(size.width, size.height);
    const mapSvg = svg.cloneNode(true) as SVGSVGElement;
    applySvgScale(mapSvg, size, mapScale);
    mapInner.replaceChildren(mapSvg, mapRect);
  };
  rebuildMinimap();

  let scale = 1;
  let fitted = true;
  let menu: OpenMenuHandle | null = null;

  const viewportSize = (): Size => ({
    width: viewport.clientWidth,
    height: viewport.clientHeight,
  });

  const currentView = (): View => {
    const contentLeft = (canvas.clientWidth - size.width * scale) / 2;
    const contentTop = (canvas.clientHeight - size.height * scale) / 2;
    return {
      scale,
      x: contentLeft - viewport.scrollLeft,
      y: contentTop - viewport.scrollTop,
    };
  };

  const updateMinimap = () => {
    if (!svg) return;
    const view = currentView();
    const vs = viewportSize();
    minimap.hidden = isWholeVisible(view, size, vs);
    const r = minimapRect(view, size, vs);
    mapRect.style.left = `${r.x * mapScale}px`;
    mapRect.style.top = `${r.y * mapScale}px`;
    mapRect.style.width = `${r.width * mapScale}px`;
    mapRect.style.height = `${r.height * mapScale}px`;
  };

  const paint = () => {
    if (!svg) return;
    applySvgScale(svg, size, scale);
    readout
      .querySelector(".ui-button-label")
      ?.replaceChildren(formatScale(scale));
    updateMinimap();
  };

  const fit = () => {
    scale = fitView(size, viewportSize()).scale;
    fitted = true;
    applySvgScale(svg!, size, scale);
    viewport.scrollLeft = 0;
    viewport.scrollTop = 0;
    paint();
  };

  const zoomAtPoint = (factor: number, at: { x: number; y: number }) => {
    const view = currentView();
    const contentX = (at.x - view.x) / scale;
    const contentY = (at.y - view.y) / scale;
    const next = clampScale(scale * factor);
    if (next === scale) return;
    scale = next;
    fitted = false;
    applySvgScale(svg!, size, scale);
    const contentLeft = (canvas.clientWidth - size.width * scale) / 2;
    const contentTop = (canvas.clientHeight - size.height * scale) / 2;
    viewport.scrollLeft = Math.max(0, contentLeft - (at.x - contentX * scale));
    viewport.scrollTop = Math.max(0, contentTop - (at.y - contentY * scale));
    paint();
  };

  const zoomCentre = (factor: number) => {
    const vs = viewportSize();
    zoomAtPoint(factor, { x: vs.width / 2, y: vs.height / 2 });
  };

  const zoomTo = (level: number) => {
    zoomAtPoint(clampScale(level) / scale, {
      x: viewportSize().width / 2,
      y: viewportSize().height / 2,
    });
  };

  function toggleZoomMenu(): void {
    if (menu) {
      menu.close();
      return;
    }
    const entries: MenuEntry[] = [
      {
        type: "radio",
        group: "diagram-zoom",
        id: "fit",
        label: "Fit",
        checked: fitted,
        onSelect: fit,
      },
      { type: "separator" },
      ...ZOOM_PRESETS.map((level): MenuEntry => ({
        type: "radio",
        group: "diagram-zoom",
        id: `zoom-${Math.round(level * 100)}`,
        label: formatScale(level),
        checked: !fitted && Math.abs(scale - level) < 1e-6,
        onSelect: () => zoomTo(level),
      })),
    ];
    menu = openMenu(readout, entries, {
      placement: "bottom-start",
      label: "Zoom",
      keepOrder: true,
      onClose: () => {
        menu = null;
      },
    });
  }

  // ── Viewport input ─────────────────────────────────────────────────────
  viewport.addEventListener(
    "wheel",
    (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const box = viewport.getBoundingClientRect();
      const factor = Math.exp(-e.deltaY * WHEEL_ZOOM_SPEED);
      zoomAtPoint(factor, { x: e.clientX - box.left, y: e.clientY - box.top });
    },
    { passive: false },
  );

  let drag: {
    x: number;
    y: number;
    left: number;
    top: number;
  } | null = null;
  viewport.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    drag = {
      x: e.clientX,
      y: e.clientY,
      left: viewport.scrollLeft,
      top: viewport.scrollTop,
    };
    viewport.setPointerCapture(e.pointerId);
    viewport.classList.add("is-dragging");
  });
  viewport.addEventListener("pointermove", (e) => {
    if (!drag) return;
    viewport.scrollLeft = drag.left - (e.clientX - drag.x);
    viewport.scrollTop = drag.top - (e.clientY - drag.y);
    updateMinimap();
  });
  const endDrag = (e: PointerEvent) => {
    if (!drag) return;
    drag = null;
    viewport.classList.remove("is-dragging");
    if (viewport.hasPointerCapture(e.pointerId)) {
      viewport.releasePointerCapture(e.pointerId);
    }
  };
  viewport.addEventListener("pointerup", endDrag);
  viewport.addEventListener("pointercancel", endDrag);
  viewport.addEventListener("scroll", updateMinimap);

  const centreFromMap = (e: PointerEvent) => {
    const box = mapInner.getBoundingClientRect();
    const targetX = (e.clientX - box.left) / mapScale;
    const targetY = (e.clientY - box.top) / mapScale;
    const contentLeft = (canvas.clientWidth - size.width * scale) / 2;
    const contentTop = (canvas.clientHeight - size.height * scale) / 2;
    viewport.scrollLeft = Math.max(
      0,
      contentLeft - (viewportSize().width / 2 - targetX * scale),
    );
    viewport.scrollTop = Math.max(
      0,
      contentTop - (viewportSize().height / 2 - targetY * scale),
    );
    updateMinimap();
  };
  let mapDrag = false;
  minimap.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    mapDrag = true;
    minimap.setPointerCapture(e.pointerId);
    centreFromMap(e);
  });
  minimap.addEventListener("pointermove", (e) => {
    if (mapDrag) centreFromMap(e);
  });
  const endMapDrag = (e: PointerEvent) => {
    mapDrag = false;
    if (minimap.hasPointerCapture(e.pointerId)) {
      minimap.releasePointerCapture(e.pointerId);
    }
  };
  minimap.addEventListener("pointerup", endMapDrag);
  minimap.addEventListener("pointercancel", endMapDrag);

  viewport.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const step = e.shiftKey ? PAN_STEP * 4 : PAN_STEP;
    if (e.key === "ArrowLeft") viewport.scrollLeft -= step;
    else if (e.key === "ArrowRight") viewport.scrollLeft += step;
    else if (e.key === "ArrowUp") viewport.scrollTop -= step;
    else if (e.key === "ArrowDown") viewport.scrollTop += step;
    else if (e.key === "+" || e.key === "=") zoomCentre(ZOOM_STEP);
    else if (e.key === "-" || e.key === "_") zoomCentre(1 / ZOOM_STEP);
    else if (e.key === "0") zoomTo(1);
    else if (e.key === "f" || e.key === "F") fit();
    else return;
    e.preventDefault();
    updateMinimap();
  });

  const resize = new ResizeObserver(() => {
    if (fitted) fit();
    else paint();
  });
  resize.observe(viewport);

  // ── Source pane (inline text diagrams) ─────────────────────────────────
  let originalSource = init.source ?? "";
  let originalSvg = init.svg;
  let editing = false;
  let sourcePane: HTMLElement | null = null;
  let textarea: HTMLTextAreaElement | null = null;
  let status: HTMLElement | null = null;
  let liveTimer: ReturnType<typeof setTimeout> | null = null;
  let liveVersion = 0;
  let awaitingApply = false;

  const setSvgMarkup = (markup: string) => {
    const next = parseSvgMarkup(markup);
    if (!next) return;
    svg = next;
    size = prepareForViewer(svg);
    canvas.replaceChildren(svg);
    rebuildMinimap();
    if (fitted) fit();
    else paint();
  };

  const runLive = async (recheck = false) => {
    if (!textarea || !status) return;
    const version = ++liveVersion;
    const code = textarea.value;
    if (!code.trim()) {
      status.hidden = false;
      status.replaceChildren(
        createEmptyState({ title: "Nothing to preview yet" }),
      );
      return;
    }
    const outcome = await renderDiagramSource(init.kind, code, recheck);
    if (version !== liveVersion || !editing) return;
    if (outcome.ok) {
      status.replaceChildren();
      status.hidden = true;
      setSvgMarkup(outcome.svg);
      return;
    }
    status.hidden = false;
    if (outcome.cliError) {
      const model = cliDiagramErrorModel(outcome.cliError, {
        onOpenDocs: () => openCliDiagramDocs(init.kind),
        onCheckAgain: () => void runLive(true),
      });
      status.replaceChildren(
        createInlineError({
          message: model.message,
          reason: model.reason,
          hint: model.hint,
          actions: model.actions,
        }),
      );
    } else {
      status.replaceChildren(
        createInlineError({ message: outcome.message, reason: outcome.reason }),
      );
    }
  };

  const scheduleLive = () => {
    if (liveTimer) clearTimeout(liveTimer);
    liveTimer = setTimeout(() => {
      liveTimer = null;
      void runLive();
    }, LIVE_PREVIEW_DEBOUNCE_MS);
  };

  function exitEditMode(): void {
    editing = false;
    liveVersion++;
    if (liveTimer) clearTimeout(liveTimer);
    liveTimer = null;
    sourcePane?.remove();
    sourcePane = null;
    textarea = null;
    status = null;
    updateActions();
  }

  function enterEditMode(): void {
    if (!editable || editing) return;
    editing = true;
    sourcePane = el("div", "diagram-viewer-source");
    textarea = createTextarea({
      value: originalSource,
      rows: 16,
      ariaLabel: `${init.title} source`,
      className: "diagram-viewer-source-editor",
    });
    textarea.spellcheck = false;
    textarea.setAttribute("autocapitalize", "off");
    status = el("div", "diagram-viewer-source-status");
    status.hidden = true;
    textarea.addEventListener("input", scheduleLive);
    textarea.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        cancelEdit();
      } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        e.stopPropagation();
        applyEdit();
      }
    });
    sourcePane.append(textarea, status);
    stage.insertBefore(sourcePane, previewPane);
    updateActions();
    textarea.focus();
  }

  function cancelEdit(): void {
    if (!editing) return;
    if (textarea) textarea.value = originalSource;
    setSvgMarkup(originalSvg);
    exitEditMode();
  }

  function applyEdit(): void {
    if (!editing || !textarea) return;
    awaitingApply = true;
    postTypedMessage(MessageType.DIAGRAM_VIEWER_APPLY, {
      kind: init.kind,
      index: init.index,
      source: textarea.value,
      expectedSource: originalSource,
    });
  }

  const onApplyResult = (event: MessageEvent) => {
    const data = event.data as {
      type?: string;
      kind?: string;
      index?: number;
      ok?: boolean;
    } | null;
    if (
      data?.type !== MessageType.DIAGRAM_VIEWER_APPLY_RESULT ||
      data.kind !== init.kind ||
      data.index !== init.index ||
      !editing ||
      !awaitingApply
    ) {
      return;
    }
    awaitingApply = false;
    if (data.ok) {
      originalSource = textarea?.value ?? originalSource;
      originalSvg = svg ? new XMLSerializer().serializeToString(svg) : init.svg;
      exitEditMode();
      return;
    }
    if (status) {
      status.hidden = false;
      status.replaceChildren(
        createInlineError({
          message: "Could not apply the edit to the note",
          reason:
            "The note changed since the viewer opened, or the diagram is no longer there. Copy your changes and reopen the diagram.",
        }),
      );
    }
  };
  window.addEventListener("message", onApplyResult);

  function updateActions(): void {
    const inEdit = editing;
    const showEdit = !inEdit && editable;
    const showLinked =
      !inEdit && !editable && linkedFile && Boolean(init.filePath);
    editButton.hidden = !showEdit;
    cancelButton.hidden = !inEdit;
    applyButton.hidden = !inEdit;
    openEditorButton.hidden = !showLinked;
    shell.refreshOverflow();
  }
  updateActions();

  fit();
  viewport.focus();

  return {
    destroy: () => {
      if (liveTimer) clearTimeout(liveTimer);
      window.removeEventListener("message", onApplyResult);
      resize.disconnect();
      menu?.close();
    },
  };
}
