/**
 * Shared zoom labels, presets and menu entries for document panels (spec 196).
 * PDF keeps pdf.js scale keywords/levels; Office, BPMN and the CLI preview use
 * the same labels, step and formatter.
 */
import type { MenuEntry } from "./uiDomOverlays";

export const FIT_WIDTH = "page-width";
export const FIT_PAGE = "page-fit";

/** Fixed zoom levels offered in the menu, as scale factors. */
export const ZOOM_LEVELS: readonly number[] = [0.5, 0.75, 1, 1.25, 1.5, 2];

/** One zoom button step (CLI preview / keyboard zoom). */
export const ZOOM_STEP = 1.25;

export const ZOOM_LABELS = {
  zoomOut: "Zoom out",
  zoomIn: "Zoom in",
  fit: "Fit diagram",
  reset: "Reset zoom to 100%",
  menu: "Zoom",
  fitWidth: "Fit width",
  fitPage: "Fit page",
} as const;

export const ZOOM_SHORTCUTS = {
  zoomIn: "+",
  zoomOut: "-",
  reset: "0",
  fit: "F",
} as const;

/** "100%" for a scale of 1. */
export function formatZoom(scale: number): string {
  if (!Number.isFinite(scale) || scale <= 0) return "100%";
  return `${Math.round(scale * 100)}%`;
}

export interface ZoomMenuOptions {
  group?: string;
  fitWidthLabel?: string;
  fitPageLabel?: string;
  levels?: readonly number[];
  fitWidthChecked?: boolean;
  fitPageChecked?: boolean;
  isLevelChecked?: (level: number) => boolean;
  onFitWidth: () => void;
  onFitPage: () => void;
  onLevel: (level: number) => void;
}

/** Shared Fit width / Fit page / preset levels menu entries. */
export function createZoomMenuEntries(options: ZoomMenuOptions): MenuEntry[] {
  const group = options.group ?? "panel-zoom";
  const levels = options.levels ?? ZOOM_LEVELS;
  const radio = (
    id: string,
    label: string,
    checked: boolean,
    onSelect: () => void,
  ): MenuEntry => ({ type: "radio", group, id, label, checked, onSelect });
  return [
    radio(
      "fit-width",
      options.fitWidthLabel ?? ZOOM_LABELS.fitWidth,
      options.fitWidthChecked === true,
      options.onFitWidth,
    ),
    radio(
      "fit-page",
      options.fitPageLabel ?? ZOOM_LABELS.fitPage,
      options.fitPageChecked === true,
      options.onFitPage,
    ),
    { type: "separator" },
    ...levels.map((level) =>
      radio(
        `zoom-${Math.round(level * 100)}`,
        formatZoom(level),
        options.isLevelChecked?.(level) ?? false,
        () => options.onLevel(level),
      ),
    ),
  ];
}

function isPdfLevel(scaleValue: string, level: number): boolean {
  const n = Number(scaleValue);
  return Number.isFinite(n) && Math.abs(n - level) < 1e-6;
}

/** PDF zoom menu: Fit width, Fit page and fixed levels; `apply` gets the value. */
export function zoomMenuEntries(
  scaleValue: string,
  apply: (value: string) => void,
): MenuEntry[] {
  return createZoomMenuEntries({
    group: "pdf-zoom",
    fitWidthChecked: scaleValue === FIT_WIDTH,
    fitPageChecked: scaleValue === FIT_PAGE,
    isLevelChecked: (level) => isPdfLevel(scaleValue, level),
    onFitWidth: () => apply(FIT_WIDTH),
    onFitPage: () => apply(FIT_PAGE),
    onLevel: (level) => apply(String(level)),
  });
}
