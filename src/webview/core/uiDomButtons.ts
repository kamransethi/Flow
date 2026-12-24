/**
 * DOM builders for the shared button/icon/badge/chip/spinner primitives, for
 * plain-DOM surfaces (editor dialogs, overlays). They emit the same class names
 * and attributes as the React components in src/webview/components, because
 * both read uiButtonModel.ts.
 */
import {
  badgeClass,
  buttonModel,
  CHIP_REMOVE_ICON,
  chipRemoveLabel,
  iconButtonModel,
  iconModel,
  iconSizeForControl,
  spinnerModel,
  type BadgeSize,
  type BadgeVariant,
  type ButtonModelInput,
  type ControlModel,
  type IconButtonModelInput,
  type IconSize,
  type SpinnerSize,
} from "./uiButtonModel";

const SVG_NS = "http://www.w3.org/2000/svg";

function applyAttrs(el: Element, attrs: Record<string, string>): void {
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
}

/** A Phosphor Duotone SVG, a gap SVG, or a codicon. */
export function createIcon(
  name: string,
  size: IconSize = 16,
): HTMLElement | SVGElement {
  const model = iconModel(name, size);
  if (model.kind === "codicon") {
    const span = document.createElement("span");
    span.className = model.className;
    applyAttrs(span, model.attrs);
    return span;
  }
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", model.className);
  applyAttrs(svg, model.attrs);
  svg.innerHTML = model.body;
  return svg;
}

/** A 16px menu item icon in the shared muted menu-icon slot. */
export function createMenuIcon(name: string): HTMLElement | SVGElement {
  const icon = createIcon(name, 16);
  icon.classList.add("ui-menu-icon");
  return icon;
}

/** A small colour swatch for menu items (e.g. fixed colour presets). */
export function createSwatch(swatch: {
  fill: string;
  stroke?: string;
}): HTMLElement {
  const dot = document.createElement("span");
  dot.className = "ui-menu-swatch";
  dot.setAttribute("aria-hidden", "true");
  dot.style.background = swatch.fill;
  if (swatch.stroke) dot.style.borderColor = swatch.stroke;
  return dot;
}

export function createSpinner(
  opts: { size?: SpinnerSize; label?: string } = {},
): HTMLElement {
  const model = spinnerModel(opts.size, opts.label);
  const el = document.createElement("span");
  el.className = model.className;
  applyAttrs(el, model.attrs);
  return el;
}

function applyControl(el: HTMLButtonElement, model: ControlModel): void {
  el.type = "button";
  el.className = model.className;
  applyAttrs(el, model.attrs);
  if (model.disabled) el.disabled = true;
  if (model.hint) {
    const hint = document.createElement("span");
    hint.className = "ui-button-hint";
    hint.id = model.hint.id;
    hint.hidden = true;
    hint.textContent = model.hint.text;
    el.appendChild(hint);
  }
}

export interface CreateButtonOptions extends ButtonModelInput {
  label: string | Node;
  iconStart?: string;
  iconEnd?: string;
  onClick?: (event: MouseEvent) => void;
}

export function createButton(opts: CreateButtonOptions): HTMLButtonElement {
  const model = buttonModel(opts);
  const el = document.createElement("button");
  const iconSize = iconSizeForControl(opts.size ?? "md");
  if (opts.loading) {
    el.appendChild(createSpinner({ size: "sm" }));
  } else if (opts.iconStart) {
    el.appendChild(createIcon(opts.iconStart, iconSize));
  }
  const label = document.createElement("span");
  label.className = "ui-button-label";
  label.append(opts.label);
  el.appendChild(label);
  if (opts.iconEnd) el.appendChild(createIcon(opts.iconEnd, iconSize));
  applyControl(el, model);
  if (opts.onClick) el.addEventListener("click", opts.onClick);
  return el;
}

export interface CreateIconButtonOptions extends IconButtonModelInput {
  icon: string;
  onClick?: (event: MouseEvent) => void;
}

export function createIconButton(
  opts: CreateIconButtonOptions,
): HTMLButtonElement {
  const model = iconButtonModel(opts);
  const el = document.createElement("button");
  el.appendChild(createIcon(opts.icon, iconSizeForControl(opts.size ?? "md")));
  applyControl(el, model);
  if (opts.onClick) el.addEventListener("click", opts.onClick);
  return el;
}

export function createBadge(
  text: string,
  opts: { variant?: BadgeVariant; size?: BadgeSize } = {},
): HTMLElement {
  const el = document.createElement("span");
  el.className = badgeClass(opts.variant, opts.size, "badge");
  el.textContent = text;
  return el;
}

export interface CreateChipOptions {
  label: string;
  /** Tone: neutral, info, success, warning, danger or accent. */
  variant?: BadgeVariant;
  size?: BadgeSize;
  /** Highlighted, for a chip that acts as a filter or choice. */
  selected?: boolean;
  /** Presence makes the chip removable. */
  onRemove?: () => void;
  removeLabel?: string;
}

export function createChip(opts: CreateChipOptions): HTMLElement {
  const el = document.createElement("span");
  el.className = badgeClass(
    opts.variant,
    opts.size,
    "chip",
    undefined,
    opts.selected,
  );
  if (opts.selected) el.dataset.selected = "true";
  const label = document.createElement("span");
  label.className = "ui-chip-label";
  label.textContent = opts.label;
  el.appendChild(label);
  if (opts.onRemove) {
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "ui-chip-remove";
    const text = chipRemoveLabel(opts.label, opts.removeLabel);
    remove.setAttribute("aria-label", text);
    remove.title = text;
    remove.appendChild(createIcon(CHIP_REMOVE_ICON, 14));
    remove.addEventListener("click", opts.onRemove);
    el.appendChild(remove);
  }
  return el;
}
