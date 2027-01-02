/**
 * Preview viewport for the shared text-diagram workbench (spec 276, ported
 * from the spec 170 diagram viewer): pan, wheel/keyboard zoom, fit, native
 * scrollbars and a minimap over a sanitized inline SVG.
 */
import { createButton, createIconButton } from "../core/uiDomButtons";
import {
  openMenu,
  type MenuEntry,
  type OpenMenuHandle,
} from "../core/uiDomOverlays";
import type { PanelShellDomItem } from "../core/uiDomPanels";
import { ZOOM_LABELS } from "../core/panelZoom";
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

const MINIMAP_MAX = 180;
const PAN_STEP = 40;
const WHEEL_ZOOM_SPEED = 0.002;
const ZOOM_STORAGE_KEY = "flowTextDiagramZoom";

export interface PreviewViewportHandle {
  viewport: HTMLElement;
  previewHost: HTMLElement;
  minimap: HTMLElement;
  items: PanelShellDomItem[];
  setSvg(markup: string): boolean;
  getSvg(): SVGSVGElement | null;
  getSvgMarkup(): string;
  clear(): void;
  fit(): void;
  destroy(): void;
}

export function createPreviewViewport(): PreviewViewportHandle {
  const viewport = document.createElement("div");
  viewport.className = "diagram-viewer-viewport";
  viewport.tabIndex = 0;
  viewport.setAttribute("role", "img");
  viewport.setAttribute(
    "aria-label",
    "Diagram preview. Arrow keys pan, plus and minus zoom, 0 is 100%, F fits.",
  );
  const canvas = document.createElement("div");
  canvas.className = "diagram-viewer-canvas";
  const previewHost = document.createElement("div");
  previewHost.className = "cli-diagram-preview";
  canvas.append(previewHost);
  viewport.append(canvas);

  const minimap = document.createElement("div");
  minimap.className = "diagram-viewer-minimap";
  minimap.setAttribute("aria-hidden", "true");
  const mapInner = document.createElement("div");
  mapInner.className = "diagram-viewer-minimap-inner";
  const mapRect = document.createElement("div");
  mapRect.className = "diagram-viewer-minimap-rect";
  minimap.append(mapInner);

  const storedZoom = (() => {
    try {
      const raw = localStorage.getItem(ZOOM_STORAGE_KEY);
      if (!raw || raw === "fit") return null;
      const parsed = Number(raw);
      return Number.isFinite(parsed) && parsed > 0 ? clampScale(parsed) : null;
    } catch {
      return null;
    }
  })();
  let svg: SVGSVGElement | null = null;
  let size: Size = { width: 800, height: 600 };
  let scale = storedZoom ?? 1;
  let fitted = storedZoom === null;
  let mapScale = 1;
  let menu: OpenMenuHandle | null = null;
  const persistZoom = () => {
    try {
      localStorage.setItem(ZOOM_STORAGE_KEY, fitted ? "fit" : String(scale));
    } catch {
      /* storage may be unavailable; zoom still works in-memory */
    }
  };

  const readout = createButton({
    label: "100%",
    variant: "ghost",
    size: "sm",
    iconEnd: "chevron-down",
    extraClass: "diagram-viewer-readout cli-diagram-zoom-readout",
    title: "Zoom presets",
    onClick: () => toggleZoomMenu(),
  });
  readout.setAttribute("aria-haspopup", "menu");

  const zoomOut = createIconButton({
    icon: "zoom-out",
    label: ZOOM_LABELS.zoomOut,
    size: "sm",
    onClick: () => zoomCentre(1 / ZOOM_STEP),
  });
  const zoomIn = createIconButton({
    icon: "zoom-in",
    label: ZOOM_LABELS.zoomIn,
    size: "sm",
    onClick: () => zoomCentre(ZOOM_STEP),
  });
  const fitButton = createIconButton({
    icon: "fit",
    label: ZOOM_LABELS.fit,
    size: "sm",
    onClick: () => fit(),
  });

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

  const rebuildMinimap = () => {
    if (!svg) return;
    mapScale = MINIMAP_MAX / Math.max(1, size.width, size.height);
    const mapSvg = svg.cloneNode(true) as SVGSVGElement;
    applySvgScale(mapSvg, size, mapScale);
    mapInner.replaceChildren(mapSvg, mapRect);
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
    readout.setAttribute(
      "aria-label",
      `Reset zoom to 100%, current ${formatScale(scale)}`,
    );
    updateMinimap();
  };

  function fit(): void {
    if (!svg) return;
    scale = fitView(size, viewportSize()).scale;
    fitted = true;
    applySvgScale(svg, size, scale);
    viewport.scrollLeft = 0;
    viewport.scrollTop = 0;
    paint();
    persistZoom();
  }

  const zoomAtPoint = (factor: number, at: { x: number; y: number }) => {
    if (!svg) return;
    const view = currentView();
    const contentX = (at.x - view.x) / scale;
    const contentY = (at.y - view.y) / scale;
    const next = clampScale(scale * factor);
    if (next === scale) return;
    scale = next;
    fitted = false;
    applySvgScale(svg, size, scale);
    const contentLeft = (canvas.clientWidth - size.width * scale) / 2;
    const contentTop = (canvas.clientHeight - size.height * scale) / 2;
    viewport.scrollLeft = Math.max(0, contentLeft - (at.x - contentX * scale));
    viewport.scrollTop = Math.max(0, contentTop - (at.y - contentY * scale));
    paint();
    persistZoom();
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

  viewport.addEventListener(
    "wheel",
    (e) => {
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      const deltaY = e.deltaY * unit;
      if (deltaY === 0) return;
      e.preventDefault();
      const box = viewport.getBoundingClientRect();
      const factor = Math.exp(-deltaY * WHEEL_ZOOM_SPEED);
      zoomAtPoint(factor, { x: e.clientX - box.left, y: e.clientY - box.top });
    },
    { passive: false },
  );

  let drag: { x: number; y: number; left: number; top: number } | null = null;
  viewport.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    if (
      e.target instanceof Element &&
      e.target.closest("button, a, input, select, textarea, .ui-inline-error")
    ) {
      return;
    }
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
    if (!svg) return;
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

  const items: PanelShellDomItem[] = [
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
  ];

  return {
    viewport,
    previewHost,
    minimap,
    items,
    setSvg(markup: string): boolean {
      const next = parseSvgMarkup(markup);
      if (!next) return false;
      svg = next;
      svg.classList.add("cli-diagram-svg");
      size = prepareForViewer(svg);
      previewHost.replaceChildren(svg);
      rebuildMinimap();
      if (fitted) fit();
      else paint();
      return true;
    },
    getSvg: () => svg,
    getSvgMarkup(): string {
      return svg ? new XMLSerializer().serializeToString(svg) : "";
    },
    clear(): void {
      svg = null;
      previewHost.replaceChildren();
      minimap.hidden = true;
      mapInner.replaceChildren();
    },
    fit,
    destroy: () => {
      resize.disconnect();
      menu?.close();
    },
  };
}
