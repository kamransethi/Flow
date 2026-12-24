/**
 * Pure model for the shared toggle-type controls (checkbox, radio, switch,
 * slider, segmented control, tabs).
 *
 * The React components (src/webview/components) and the DOM builders
 * (uiDomControls.ts) both derive class names and keyboard behaviour from here,
 * so the two renderings cannot drift. Styles live in shared/ui/control.css and
 * segmented.css.
 */
import type { ControlSize } from "./uiButtonModel";

export type ControlOrientation = "vertical" | "horizontal";

const cx = (...parts: Array<string | false | undefined>): string =>
  parts.filter(Boolean).join(" ");

export interface ToggleModelInput {
  block: "checkbox" | "radio" | "switch";
  size?: ControlSize;
  disabled?: boolean;
  extraClass?: string;
}

/** Class of the wrapping `<label>` of a checkbox, radio or switch. */
export function toggleClass(input: ToggleModelInput): string {
  return cx(
    "ui-toggle",
    `ui-${input.block}`,
    `ui-toggle-${input.size ?? "md"}`,
    input.disabled === true && "ui-toggle-disabled",
    input.extraClass,
  );
}

export function radioGroupClass(
  orientation: ControlOrientation = "vertical",
  extraClass?: string,
): string {
  return cx("ui-radio-group", `ui-radio-group-${orientation}`, extraClass);
}

export function sliderClass(size: ControlSize = "md", extraClass?: string) {
  return cx("ui-slider", `ui-slider-${size}`, extraClass);
}

/** 0-100 position of `value` in `[min, max]`, used for the filled part of the track. */
export function sliderPercent(value: number, min: number, max: number): number {
  if (!(max > min)) return 0;
  const pct = ((value - min) / (max - min)) * 100;
  return Math.min(100, Math.max(0, pct));
}

export function sliderFillStyle(
  value: number,
  min: number,
  max: number,
): string {
  return `${Math.round(sliderPercent(value, min, max) * 100) / 100}%`;
}

export function segmentedClass(size: ControlSize = "md", extraClass?: string) {
  return cx("ui-segmented", `ui-segmented-${size}`, extraClass);
}

export function segmentedItemClass(selected: boolean, iconOnly: boolean) {
  return cx(
    "ui-segmented-item",
    selected && "ui-segmented-item-selected",
    iconOnly && "ui-segmented-item-icon-only",
  );
}

export function tabsClass(size: ControlSize = "md", extraClass?: string) {
  return cx("ui-tabs", `ui-tabs-${size}`, extraClass);
}

export function tabClass(selected: boolean): string {
  return cx("ui-tab", selected && "ui-tab-selected");
}

/**
 * Next index for an arrow/Home/End key press in a group, skipping disabled
 * items and wrapping at the ends. Returns null when the key does not move focus.
 */
export function nextControlIndex(
  key: string,
  current: number,
  disabled: readonly boolean[],
  orientation: ControlOrientation | "both" = "both",
): number | null {
  const count = disabled.length;
  if (count === 0) return null;
  const forward =
    (orientation !== "vertical" && key === "ArrowRight") ||
    (orientation !== "horizontal" && key === "ArrowDown");
  const backward =
    (orientation !== "vertical" && key === "ArrowLeft") ||
    (orientation !== "horizontal" && key === "ArrowUp");
  let step: 1 | -1;
  let from = current;
  if (forward) step = 1;
  else if (backward) step = -1;
  else if (key === "Home") {
    step = 1;
    from = -1;
  } else if (key === "End") {
    step = -1;
    from = count;
  } else return null;
  for (let i = 1; i <= count; i++) {
    const idx = (((from + step * i) % count) + count) % count;
    if (!disabled[idx]) return idx;
  }
  return null;
}

/** Index that holds the tab stop of a roving-tabindex group. */
export function rovingIndex(
  selected: number,
  disabled: readonly boolean[],
): number {
  if (selected >= 0 && !disabled[selected]) return selected;
  return disabled.findIndex((d) => !d);
}

export interface ChoiceOption {
  value: string;
  label: string;
  /** Secondary text under a radio label. */
  hint?: string;
  /** Icon name (codicon or gap icon) shown before a segmented/tab label. */
  icon?: string;
  disabled?: boolean;
}

export interface DisabledWiring {
  title?: string;
  describedBy?: string;
  hint?: { id: string; text: string };
}

/** A disabled control with a reason gets a tooltip and a hidden description. */
export function disabledWiring(
  disabled: boolean,
  reason: string | undefined,
  hintId: string,
): DisabledWiring {
  if (!disabled || !reason) return {};
  return {
    title: reason,
    describedBy: hintId,
    hint: { id: hintId, text: reason },
  };
}
