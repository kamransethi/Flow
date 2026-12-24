/**
 * Plain-DOM builders for the shared field and status components. They emit the
 * same classes and attributes as the React versions in `components/` (Field,
 * InlineStatus, ...) so both render through `shared/ui/field.css` and `status.css`.
 */
import {
  numberInputAttrs,
  parseNumberText,
  type NumberRules,
} from "./numberField";
import { createButton, createIcon } from "./uiDomButtons";

export type ControlSize = "sm" | "md" | "lg";

let fieldSeq = 0;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function icon(
  name: string,
  extra = "",
  spin = false,
): HTMLElement | SVGElement {
  const node = createIcon(name, 16);
  if (extra) node.classList.add(...extra.split(/\s+/).filter(Boolean));
  if (spin) node.classList.add("codicon-modifier-spin");
  return node;
}

export interface ControlOptions {
  size?: ControlSize;
  id?: string;
  className?: string;
  invalid?: boolean;
  disabled?: boolean;
  /** Why the control is disabled; shown as a tooltip and implies `disabled`. */
  disabledReason?: string;
  required?: boolean;
  placeholder?: string;
  value?: string;
  name?: string;
  ariaLabel?: string;
  autocomplete?: string;
}

function applyControl(
  node: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
  block: string,
  o: ControlOptions,
  size: ControlSize | undefined,
): void {
  node.className = `ui-${block}${size ? ` ui-${block}-${size}` : ""}${o.invalid ? ` ui-${block}-invalid` : ""}${o.className ? ` ${o.className}` : ""}`;
  if (o.id) node.id = o.id;
  if (o.name) node.name = o.name;
  if (o.invalid) node.setAttribute("aria-invalid", "true");
  if (o.required) node.setAttribute("aria-required", "true");
  if (o.ariaLabel) node.setAttribute("aria-label", o.ariaLabel);
  if (o.autocomplete) node.setAttribute("autocomplete", o.autocomplete);
  if (o.disabled || o.disabledReason) node.disabled = true;
  if (o.disabledReason) node.title = o.disabledReason;
}

export function createInput(
  o: ControlOptions & { type?: string } = {},
): HTMLInputElement {
  const node = document.createElement("input");
  node.type = o.type ?? "text";
  applyControl(node, "input", o, o.size ?? "md");
  if (o.placeholder) node.placeholder = o.placeholder;
  if (o.value !== undefined) node.value = o.value;
  return node;
}

export type NumberInputOptions = Omit<ControlOptions, "value"> &
  NumberRules & {
    /** A number, or the raw text (a dialog form seeds fields with strings). */
    value?: number | string | null;
  };

/** A number input that never yields NaN: read it with `readNumberInput`. */
export function createNumberInput(
  o: NumberInputOptions = {},
): HTMLInputElement {
  const { value, ...rest } = o;
  const node = createInput({
    ...rest,
    type: "number",
    value: value === null || value === undefined ? "" : String(value),
  });
  const attrs = numberInputAttrs(o);
  node.inputMode = attrs.inputMode;
  if (attrs.min !== undefined) node.min = String(attrs.min);
  if (attrs.max !== undefined) node.max = String(attrs.max);
  node.step = String(attrs.step);
  return node;
}

/** The input's number, or null when it is empty or not a number. */
export function readNumberInput(input: HTMLInputElement): number | null {
  return parseNumberText(input.value);
}

export function createSelect(
  o: ControlOptions & {
    options: { value: string; label: string; disabled?: boolean }[];
  },
): HTMLSelectElement {
  const node = document.createElement("select");
  applyControl(node, "select", o, o.size ?? "md");
  for (const opt of o.options) {
    const option = document.createElement("option");
    option.value = opt.value;
    option.textContent = opt.label;
    if (opt.disabled) option.disabled = true;
    node.appendChild(option);
  }
  if (o.value !== undefined) node.value = o.value;
  return node;
}

export function createTextarea(
  o: Omit<ControlOptions, "size"> & { rows?: number } = {},
): HTMLTextAreaElement {
  const node = document.createElement("textarea");
  applyControl(node, "textarea", o, undefined);
  node.rows = o.rows ?? 3;
  if (o.placeholder) node.placeholder = o.placeholder;
  if (o.value !== undefined) node.value = o.value;
  return node;
}

export interface FieldOptions {
  label: string;
  control: HTMLElement;
  description?: string;
  error?: string;
  required?: boolean;
  id?: string;
}

/** A composite control (combobox) marks the element that carries the id and aria attributes. */
function fieldTarget(control: HTMLElement): HTMLElement {
  return control.querySelector<HTMLElement>("[data-field-control]") ?? control;
}

/** Builds label + control + hint + error and wires id, aria-describedby and aria-invalid. */
export function createField(o: FieldOptions): HTMLElement {
  const target = fieldTarget(o.control);
  const id = o.id || target.id || `ui-field-dom-${++fieldSeq}`;
  target.id = id;
  const root = el("div", "ui-field");
  root.dataset.controlId = id;

  const label = el("label", "ui-field-label", o.label);
  label.htmlFor = id;
  if (o.required) {
    const star = el("span", "ui-field-required", " *");
    star.setAttribute("aria-hidden", "true");
    label.appendChild(star);
    target.setAttribute("aria-required", "true");
  }
  root.appendChild(label);

  const wrap = el("div", "ui-field-control");
  wrap.appendChild(o.control);
  root.appendChild(wrap);

  if (o.description) {
    const desc = el("div", "ui-field-description", o.description);
    desc.id = `${id}-desc`;
    root.appendChild(desc);
  }
  setFieldError(root, o.error);
  return root;
}

/** Shows or clears the error under a field built by `createField`. */
export function setFieldError(field: HTMLElement, message?: string): void {
  const id = field.dataset.controlId;
  const wrapped = field.querySelector<HTMLElement>(
    ".ui-field-control > :first-child",
  );
  const control = wrapped ? fieldTarget(wrapped) : null;
  field.querySelector(".ui-field-error")?.remove();
  const hasDesc = !!field.querySelector(".ui-field-description");
  if (message && id) {
    const err = el("div", "ui-field-error", message);
    err.id = `${id}-err`;
    err.setAttribute("role", "alert");
    field.appendChild(err);
  }
  field.classList.toggle("ui-field-invalid", !!message);
  if (!control || !id) return;
  const ids = [hasDesc ? `${id}-desc` : "", message ? `${id}-err` : ""].filter(
    Boolean,
  );
  if (ids.length) control.setAttribute("aria-describedby", ids.join(" "));
  else control.removeAttribute("aria-describedby");
  const block = ["ui-input", "ui-select", "ui-textarea"].find((b) =>
    control.classList.contains(b),
  );
  if (block) control.classList.toggle(`${block}-invalid`, !!message);
  if (message) control.setAttribute("aria-invalid", "true");
  else control.removeAttribute("aria-invalid");
}

export type InlineStatusState =
  "idle" | "saving" | "saved" | "error" | "warning" | "info" | "neutral";

const STATUS_ICON = {
  saving: "loading",
  saved: "check",
  error: "error",
  warning: "warning",
  info: "info",
  neutral: "circle-outline",
} as const;

const STATUS_LABEL = {
  saving: "Saving\u2026",
  saved: "Saved",
  error: "Could not save.",
  warning: "",
  info: "",
  neutral: "",
} as const;

export function createInlineStatus(
  state: InlineStatusState,
  message?: string,
): HTMLElement {
  const root = el("span", `ui-inline-status ui-inline-status-${state}`);
  root.setAttribute("role", state === "error" ? "alert" : "status");
  if (state === "idle") return root;
  root.appendChild(icon(STATUS_ICON[state], "", state === "saving"));
  root.appendChild(
    el("span", "ui-inline-status-text", message ?? STATUS_LABEL[state]),
  );
  return root;
}

export interface InlineProgressOptions {
  value?: number;
  label: string;
  onStop?: () => void;
  stopLabel?: string;
}

export function createInlineProgress(o: InlineProgressOptions): HTMLElement {
  const determinate = typeof o.value === "number" && Number.isFinite(o.value);
  const pct = determinate
    ? Math.min(100, Math.max(0, Math.round(o.value as number)))
    : undefined;
  const root = el(
    "div",
    `ui-inline-progress${determinate ? "" : " ui-inline-progress-indeterminate"}`,
  );
  root.appendChild(el("span", "ui-inline-progress-label", o.label));
  const bar = el("div", "ui-inline-progress-bar");
  bar.setAttribute("role", "progressbar");
  bar.setAttribute("aria-label", o.label);
  bar.setAttribute("aria-valuemin", "0");
  bar.setAttribute("aria-valuemax", "100");
  if (pct !== undefined) bar.setAttribute("aria-valuenow", String(pct));
  const fill = el("div", "ui-inline-progress-fill");
  if (pct !== undefined) fill.style.setProperty("--ui-progress", `${pct}%`);
  bar.appendChild(fill);
  root.appendChild(bar);
  if (o.onStop) {
    root.appendChild(
      createButton({
        label: o.stopLabel ?? "Stop",
        variant: "secondary",
        size: "sm",
        onClick: o.onStop,
      }),
    );
  }
  return root;
}

export interface InlineErrorAction {
  label: string;
  onClick: () => void;
  variant?: "secondary" | "ghost";
  loading?: boolean;
  disabled?: boolean;
}

export interface InlineErrorOptions {
  message: string;
  reason?: string;
  hint?: string;
  /** Inline progress shown for a long-running retry/install. */
  progress?: { label: string; value?: number };
  onRetry?: () => void;
  onDismiss?: () => void;
  retryLabel?: string;
  dismissLabel?: string;
  /** Explicit action buttons; overrides onRetry / onDismiss when present. */
  actions?: InlineErrorAction[];
}

export function createInlineError(o: InlineErrorOptions): HTMLElement {
  const root = el("div", "ui-inline-error");
  root.setAttribute("role", "alert");
  root.appendChild(icon("error", "ui-inline-error-icon"));
  const body = el("div", "ui-inline-error-body");
  body.appendChild(el("div", "ui-inline-error-title", o.message));
  if (o.reason) body.appendChild(el("div", "ui-inline-error-reason", o.reason));
  if (o.hint) body.appendChild(el("div", "ui-inline-error-hint", o.hint));
  if (o.progress) body.appendChild(createInlineProgress(o.progress));
  root.appendChild(body);
  const actionList: InlineErrorAction[] = o.actions ?? [
    ...(o.onRetry
      ? [
          {
            label: o.retryLabel ?? "Retry",
            onClick: o.onRetry,
            variant: "secondary" as const,
          },
        ]
      : []),
    ...(o.onDismiss
      ? [
          {
            label: o.dismissLabel ?? "Dismiss",
            onClick: o.onDismiss,
            variant: "ghost" as const,
          },
        ]
      : []),
  ];
  if (actionList.length > 0) {
    const actions = el("div", "ui-inline-error-actions");
    for (const a of actionList) {
      actions.appendChild(
        createButton({
          label: a.label,
          variant: a.variant ?? "secondary",
          size: "sm",
          loading: a.loading,
          disabled: a.disabled,
          onClick: a.onClick,
        }),
      );
    }
    root.appendChild(actions);
  }
  return root;
}

export interface EmptyStateOptions {
  icon?: string;
  title: string;
  description?: string;
  action?: { label: string; onClick: () => void };
}

function appendAction(
  root: HTMLElement,
  block: string,
  action: { label: string; onClick: () => void },
): void {
  const wrap = el("div", `${block}-action`);
  wrap.appendChild(
    createButton({
      label: action.label,
      variant: "secondary",
      size: "md",
      onClick: action.onClick,
    }),
  );
  root.appendChild(wrap);
}

export function createEmptyState(o: EmptyStateOptions): HTMLElement {
  const root = el("div", "ui-empty-state");
  if (o.icon) {
    root.appendChild(icon(o.icon, "ui-empty-state-icon"));
  }
  root.appendChild(el("div", "ui-empty-state-title", o.title));
  if (o.description) {
    root.appendChild(el("div", "ui-empty-state-description", o.description));
  }
  if (o.action) appendAction(root, "ui-empty-state", o.action);
  return root;
}

export type PanelStatusState = "loading" | "empty" | "error" | "partial";

const PANEL_ICON: Record<PanelStatusState, string> = {
  loading: "loading",
  empty: "inbox",
  error: "error",
  partial: "warning",
};

const PANEL_TITLE: Record<PanelStatusState, string> = {
  loading: "Loading\u2026",
  empty: "Nothing here yet",
  error: "Something went wrong",
  partial: "Some content could not be loaded",
};

export interface PanelStatusOptions {
  state: PanelStatusState;
  title?: string;
  description?: string;
  icon?: string;
  action?: { label: string; onClick: () => void };
}

export function createPanelStatus(o: PanelStatusOptions): HTMLElement {
  const root = el("div", `ui-panel-status ui-panel-status-${o.state}`);
  root.setAttribute("role", o.state === "error" ? "alert" : "status");
  root.appendChild(
    icon(
      o.icon ?? PANEL_ICON[o.state],
      "ui-panel-status-icon",
      o.state === "loading",
    ),
  );
  root.appendChild(
    el("div", "ui-panel-status-title", o.title ?? PANEL_TITLE[o.state]),
  );
  if (o.description) {
    root.appendChild(el("div", "ui-panel-status-description", o.description));
  }
  if (o.action) appendAction(root, "ui-panel-status", o.action);
  return root;
}
