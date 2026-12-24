/**
 * Pure model for the shared button/icon/badge/chip/spinner primitives.
 *
 * The React components (src/webview/components) and the DOM builders
 * (uiDomButtons.ts) both derive class names and attributes from here, so the
 * two renderings cannot drift. Styles live in shared/ui/button.css and badge.css.
 */
import { GAP_ICONS, isGapIcon, type GapIcon } from "../icons/gapIcons";
import {
  PHOSPHOR_CHROME_ICONS,
  PHOSPHOR_VIEWBOX,
} from "../icons/phosphorIcons";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ControlSize = "sm" | "md" | "lg";
export type IconSize = 12 | 14 | 16 | 20;
export type BadgeVariant =
  "neutral" | "info" | "accent" | "success" | "warning" | "danger";
export type BadgeSize = "sm" | "md";
export type SpinnerSize = "sm" | "md" | "lg";

export interface ButtonModelInput {
  variant?: ButtonVariant;
  size?: ControlSize;
  /**
   * Solid red fill. Only honoured with variant "danger", and only for the final
   * confirm button of a destructive confirmation dialog. Everywhere else a
   * destructive action uses the plain danger style (red text, transparent).
   */
  solid?: boolean;
  loading?: boolean;
  disabled?: boolean;
  /** Why the control is disabled. Disabled controls always say why. */
  disabledReason?: string;
  /** Id for the hidden reason hint; required to wire aria-describedby. */
  hintId?: string;
  extraClass?: string;
  /** Tooltip; a disabled reason takes precedence. */
  title?: string;
  /** Toggle state (aria-pressed); omit for a plain button. */
  pressed?: boolean;
}

export interface ControlModel {
  className: string;
  /** String attributes only; `disabled` is returned separately. */
  attrs: Record<string, string>;
  disabled: boolean;
  hint?: { id: string; text: string };
}

const cx = (...parts: Array<string | false | undefined>): string =>
  parts.filter(Boolean).join(" ");

let hintCounter = 0;
export function nextHintId(prefix = "ui-hint"): string {
  hintCounter += 1;
  return `${prefix}-${hintCounter}`;
}

function disabledState(
  disabled: boolean,
  reason: string | undefined,
  hintId: string | undefined,
  attrs: Record<string, string>,
): ControlModel["hint"] {
  if (!disabled || !reason) return undefined;
  const id = hintId ?? nextHintId();
  attrs.title = reason;
  attrs["aria-describedby"] = id;
  return { id, text: reason };
}

export function buttonModel(input: ButtonModelInput): ControlModel {
  const variant = input.variant ?? "secondary";
  const size = input.size ?? "md";
  const loading = input.loading === true;
  const disabled = input.disabled === true || loading;
  const attrs: Record<string, string> = {};
  if (input.title) attrs.title = input.title;
  if (input.pressed !== undefined)
    attrs["aria-pressed"] = String(input.pressed);
  if (loading) attrs["aria-busy"] = "true";
  const hint = disabledState(
    input.disabled === true,
    input.disabledReason,
    input.hintId,
    attrs,
  );
  return {
    className: cx(
      "ui-button",
      `ui-button-${variant}`,
      `ui-button-${size}`,
      variant === "danger" && input.solid === true && "ui-button-danger-solid",
      loading && "ui-button-loading",
      input.pressed === true && "ui-button-pressed",
      input.extraClass,
    ),
    attrs,
    disabled,
    hint,
  };
}

export interface IconButtonModelInput {
  label: string;
  size?: ControlSize;
  danger?: boolean;
  /** Toggle state; omit for a plain (non-toggle) button. */
  pressed?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  hintId?: string;
  extraClass?: string;
}

export function iconButtonModel(input: IconButtonModelInput): ControlModel {
  const size = input.size ?? "md";
  const attrs: Record<string, string> = {
    "aria-label": input.label,
    title: input.label,
  };
  if (input.pressed !== undefined)
    attrs["aria-pressed"] = String(input.pressed);
  const hint = disabledState(
    input.disabled === true,
    input.disabledReason,
    input.hintId,
    attrs,
  );
  return {
    className: cx(
      "ui-icon-button",
      `ui-icon-button-${size}`,
      input.danger === true && "ui-icon-button-danger",
      input.pressed === true && "ui-icon-button-pressed",
      input.extraClass,
    ),
    attrs,
    disabled: input.disabled === true,
    hint,
  };
}

/** Glyph size inside each control size. */
export function iconSizeForControl(size: ControlSize): IconSize {
  return size === "sm" ? 14 : size === "lg" ? 20 : 16;
}

export type IconModel =
  | { kind: "codicon"; className: string; attrs: Record<string, string> }
  | {
      kind: "svg";
      className: string;
      attrs: Record<string, string>;
      body: string;
    };

export function iconModel(name: string, size: IconSize = 16): IconModel {
  const base = `ui-icon ui-icon-${size}`;
  // Phosphor Duotone is the chrome icon style. Keeping the codicon name as a
  // class preserves existing selectors while the SVG draws the glyph. Gap
  // icons cover glyphs Phosphor lacks (the Flow mark and a few custom tools).
  const phosphor = PHOSPHOR_CHROME_ICONS[name];
  if (phosphor) {
    return {
      kind: "svg",
      className: `phosphor-icon codicon codicon-${name} ${base}`,
      body: phosphor,
      attrs: {
        width: String(size),
        height: String(size),
        viewBox: PHOSPHOR_VIEWBOX,
        fill: "currentColor",
        "aria-hidden": "true",
        focusable: "false",
      },
    };
  }
  if (isGapIcon(name)) {
    const gap: GapIcon = GAP_ICONS[name];
    return {
      kind: "svg",
      className: base,
      body: gap.body,
      attrs: {
        width: String(size),
        height: String(size),
        viewBox: gap.viewBox,
        fill: "currentColor",
        "aria-hidden": "true",
        focusable: "false",
      },
    };
  }
  return {
    kind: "codicon",
    className: `codicon codicon-${name} ${base}`,
    attrs: { "aria-hidden": "true" },
  };
}

export function badgeClass(
  variant: BadgeVariant = "neutral",
  size: BadgeSize = "md",
  kind: "badge" | "chip" = "badge",
  extraClass?: string,
  selected = false,
): string {
  return cx(
    `ui-${kind}`,
    `ui-${kind}-${variant}`,
    `ui-${kind}-${size}`,
    selected && `ui-${kind}-selected`,
    extraClass,
  );
}

export function spinnerModel(size: SpinnerSize = "md", label = "Loading") {
  return {
    className: `ui-spinner ui-spinner-${size}`,
    attrs: { role: "status", "aria-label": label } as Record<string, string>,
  };
}

export const CHIP_REMOVE_ICON = "close";
export function chipRemoveLabel(label: string, custom?: string): string {
  return custom ?? `Remove ${label}`;
}
