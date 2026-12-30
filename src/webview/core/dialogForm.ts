/**
 * `DialogSystem.form`: the Flow modal, built on a native `<dialog>` + showModal().
 *
 * The platform provides the top layer, focus containment, `::backdrop` and inert
 * background. This module adds the Flow rules: header with a close button,
 * Escape cancels, a backdrop click does nothing, one primary action, footer order
 * [Destructive ... far left] ... [Cancel] [Secondary] [Primary], and a primary that
 * stays disabled with a visible reason until the form is valid.
 */

import { createButton, createField } from "./dialogFormControls";
import { createIcon } from "./uiDomButtons";
import { lockBodyScroll } from "./dialogScrollLock";
import { validateNumberText } from "./numberField";

export type FormValues = Record<string, string>;

export interface DialogFormField {
  name: string;
  label: string;
  type?: "text" | "textarea" | "select" | "number";
  value?: string;
  placeholder?: string;
  /** Helper text under the control. */
  hint?: string;
  required?: boolean;
  /** DOM id of the control. Default: generated. */
  id?: string;
  /** Extra class on the control. */
  className?: string;
  /** HTML `autocomplete` token, e.g. "off" or "url". */
  autocomplete?: string;
  /** Textarea height in rows. Default 3. */
  rows?: number;
  /** Number fields: bounds, step and whole-number-only. Empty is valid unless `required`. */
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  options?: ReadonlyArray<{ value: string; label: string }>;
}

export interface DialogFormContext {
  values: FormValues;
  /** Close the dialog and resolve `form()` with `value`. */
  close(value: FormValues | null): void;
}

export interface DialogFormOptions {
  title: string;
  /**
   * "info": a read-only dialog. One primary "Close" (override with `primary`),
   * no Cancel. Escape and the close button still close it.
   */
  mode?: "form" | "info";
  fields?: ReadonlyArray<DialogFormField>;
  /** Free content above the fields: a string (rendered as text) or a node. */
  body?: string | Node;
  /** Primary button label (a verb). Ignored when `destructive.confirmLabel` is set. */
  primary?: string;
  secondary?: {
    label: string;
    onClick: (ctx: DialogFormContext) => void | Promise<void>;
  };
  /** Cancel label. Default "Cancel". */
  cancel?: string;
  /**
   * `{ confirmLabel }`: destructive confirmation. The confirm button is the solid
   * red primary and Cancel gets the initial focus.
   * `{ label, onClick }`: a danger-styled action placed far left in the footer.
   */
  destructive?:
    | { confirmLabel: string }
    | {
        label: string;
        onClick: (ctx: DialogFormContext) => void | Promise<void>;
        icon?: string;
      };
  size?: "sm" | "md" | "lg";
  /** Runs on submit; may be async. Rejection keeps the dialog open and shows the message. */
  onSubmit?: (values: FormValues) => void | Promise<void>;
  /** Form-level validation. Return a map of field name to error message, or null. */
  validate?: (values: FormValues) => Record<string, string> | null | undefined;
  /** Text shown while `onSubmit` is pending. Default "Working...". */
  pendingLabel?: string;
}

export interface DialogFormHandle {
  readonly dialog: HTMLDialogElement;
  /** Resolves with the values on success, or null when cancelled. */
  readonly result: Promise<FormValues | null>;
  /** Cancel programmatically (resolves null). */
  close(): void;
  /** Re-run validation after state outside the fields changed. */
  revalidate(): void;
}

let idCounter = 0;

export function openDialogForm(opts: DialogFormOptions): DialogFormHandle {
  const uid = `ui-dlg-${++idCounter}`;
  const opener = document.activeElement as HTMLElement | null;
  const fields = opts.fields ?? [];
  const confirmation =
    opts.destructive && "confirmLabel" in opts.destructive
      ? opts.destructive
      : null;
  const farLeft =
    opts.destructive && "label" in opts.destructive ? opts.destructive : null;

  const info = opts.mode === "info";

  const dialog = document.createElement("dialog");
  dialog.className = `ui-dialog ui-dialog-${opts.size ?? "md"}`;
  dialog.setAttribute("aria-labelledby", `${uid}-title`);

  const form = document.createElement("form");
  form.className = "ui-dialog-form";
  form.noValidate = true;
  dialog.appendChild(form);

  // Header
  const header = document.createElement("div");
  header.className = "ui-dialog-header";
  const title = document.createElement("h2");
  title.id = `${uid}-title`;
  title.className = "ui-dialog-title";
  title.textContent = opts.title;
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "ui-dialog-close";
  closeBtn.setAttribute("aria-label", "Close");
  closeBtn.append(createIcon("close", 16));
  header.append(title, closeBtn);
  form.appendChild(header);

  // Body
  const body = document.createElement("div");
  body.className = "ui-dialog-body";
  if (typeof opts.body === "string") {
    const p = document.createElement("p");
    p.className = "ui-dialog-message";
    p.textContent = opts.body;
    body.appendChild(p);
  } else if (opts.body) {
    body.appendChild(opts.body);
  }
  const parts = new Map<string, ReturnType<typeof createField>>();
  fields.forEach((f, i) => {
    const part = createField({
      id: f.id ?? `${uid}-f${i}`,
      label: f.label,
      type: f.type ?? "text",
      value: f.value ?? "",
      placeholder: f.placeholder,
      hint: f.hint,
      required: f.required,
      className: f.className,
      autocomplete: f.autocomplete,
      rows: f.rows,
      min: f.min,
      max: f.max,
      step: f.step,
      integer: f.integer,
      options: f.options,
    });
    parts.set(f.name, part);
    body.appendChild(part.root);
  });
  form.appendChild(body);

  // Status area: why the primary is disabled, pending, submit error
  const hint = document.createElement("p");
  hint.id = `${uid}-hint`;
  hint.className = "ui-dialog-hint";
  const status = document.createElement("div");
  status.className = "ui-dialog-status";
  status.setAttribute("role", "status");
  form.append(hint, status);

  // Footer
  const footer = document.createElement("div");
  footer.className = "ui-dialog-footer";
  const footerStart = document.createElement("div");
  footerStart.className = "ui-dialog-footer-start";
  const footerEnd = document.createElement("div");
  footerEnd.className = "ui-dialog-footer-end";
  footer.append(footerStart, footerEnd);
  form.appendChild(footer);

  let settle!: (v: FormValues | null) => void;
  const result = new Promise<FormValues | null>((r) => (settle = r));
  let finished = false;
  let pending = false;

  const readValues = (): FormValues => {
    const v: FormValues = {};
    for (const f of fields) v[f.name] = parts.get(f.name)!.control.value;
    return v;
  };

  const finish = (value: FormValues | null): void => {
    if (finished) return;
    finished = true;
    unlock();
    if (dialog.open) dialog.close();
    dialog.remove();
    if (opener && typeof opener.focus === "function") opener.focus();
    settle(value);
  };
  const cancel = (): void => {
    if (!pending) finish(null);
  };
  const ctx = (): DialogFormContext => ({
    values: readValues(),
    close: finish,
  });

  const cancelBtn = createButton({
    label: opts.cancel ?? "Cancel",
    variant: "secondary",
    onClick: cancel,
  });
  const secondaryBtn = opts.secondary
    ? createButton({
        label: opts.secondary.label,
        variant: "secondary",
        onClick: () => void runAction(opts.secondary!.onClick),
      })
    : null;
  const primaryBtn = createButton({
    label:
      confirmation?.confirmLabel ?? opts.primary ?? (info ? "Close" : "OK"),
    variant: confirmation ? "danger-solid" : "primary",
    iconStart: confirmation ? "trash" : undefined,
    type: "submit",
  });
  primaryBtn.setAttribute("aria-describedby", hint.id);
  const farLeftBtn = farLeft
    ? createButton({
        label: farLeft.label,
        variant: "danger",
        iconStart: farLeft.icon ?? "trash",
        onClick: () => void runAction(farLeft.onClick),
      })
    : null;

  if (farLeftBtn) footerStart.appendChild(farLeftBtn);
  if (!info) footerEnd.append(cancelBtn);
  if (secondaryBtn) footerEnd.append(secondaryBtn);
  footerEnd.append(primaryBtn);

  // Validation
  const touched = new Set<string>();
  const errorsFor = (values: FormValues): Record<string, string> => {
    const errs: Record<string, string> = {};
    for (const f of fields) {
      if (f.required && !values[f.name].trim()) {
        errs[f.name] = `${f.label} is required.`;
      } else if (f.type === "number") {
        const message = validateNumberText(values[f.name], f);
        if (message) errs[f.name] = message;
      }
    }
    const custom = opts.validate?.(values);
    if (custom) {
      for (const [k, msg] of Object.entries(custom)) {
        if (msg && !errs[k]) errs[k] = msg;
      }
    }
    return errs;
  };
  const renderErrors = (errs: Record<string, string>): void => {
    for (const f of fields) {
      const part = parts.get(f.name)!;
      const msg = touched.has(f.name) ? errs[f.name] : undefined;
      part.setError(msg);
    }
  };
  const refresh = (): Record<string, string> => {
    const errs = errorsFor(readValues());
    renderErrors(errs);
    const names = Object.keys(errs);
    const invalid = names.length > 0;
    primaryBtn.disabled = invalid || pending;
    if (invalid) {
      const missing = fields
        .filter((f) => f.required && !readValues()[f.name].trim())
        .map((f) => f.label);
      hint.textContent =
        missing.length > 0
          ? `${primaryBtn.textContent} is unavailable until you fill in: ${missing.join(", ")}.`
          : `${primaryBtn.textContent} is unavailable: ${errs[names[0]]}`;
      hint.hidden = false;
    } else {
      hint.textContent = "";
      hint.hidden = true;
    }
    return errs;
  };

  const setPending = (on: boolean): void => {
    pending = on;
    for (const b of [cancelBtn, secondaryBtn, farLeftBtn, closeBtn]) {
      if (b) b.disabled = on;
    }
    for (const part of parts.values()) part.control.disabled = on;
    status.replaceChildren();
    if (on) {
      const p = document.createElement("span");
      p.className = "ui-dialog-progress";
      p.textContent = opts.pendingLabel ?? "Working...";
      status.appendChild(p);
    }
    refresh();
    if (on) primaryBtn.disabled = true;
  };

  const showError = (e: unknown): void => {
    const err = document.createElement("span");
    err.className = "ui-dialog-error";
    err.setAttribute("role", "alert");
    err.textContent = e instanceof Error ? e.message : String(e);
    status.replaceChildren(err);
  };

  async function runAction(
    action: (c: DialogFormContext) => void | Promise<void>,
  ): Promise<void> {
    if (pending) return;
    setPending(true);
    try {
      await action(ctx());
      if (!finished) setPending(false);
    } catch (e) {
      setPending(false);
      showError(e);
    }
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (pending || finished) return;
    for (const f of fields) touched.add(f.name);
    const errs = refresh();
    const firstBad = fields.find((f) => errs[f.name]);
    if (firstBad) {
      parts.get(firstBad.name)!.control.focus();
      return;
    }
    const values = readValues();
    void (async () => {
      setPending(true);
      try {
        await opts.onSubmit?.(values);
        finish(values);
      } catch (err) {
        setPending(false);
        showError(err);
      }
    })();
  });

  for (const f of fields) {
    const part = parts.get(f.name)!;
    part.control.addEventListener("blur", () => {
      touched.add(f.name);
      refresh();
    });
    part.control.addEventListener("input", refresh);
    part.control.addEventListener("change", refresh);
  }

  closeBtn.addEventListener("click", cancel);
  // Native Escape fires `cancel`; suppress the default so pending state can veto it.
  dialog.addEventListener("cancel", (e) => {
    e.preventDefault();
    cancel();
  });
  dialog.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      cancel();
    }
  });
  // No backdrop click handler by design: stray clicks must not discard input.

  const unlock = lockBodyScroll();
  document.body.appendChild(dialog);
  refresh();
  dialog.showModal();

  const first = fields.length > 0 ? parts.get(fields[0].name)!.control : null;
  (confirmation ? cancelBtn : (first ?? primaryBtn)).focus();

  return { dialog, result, close: cancel, revalidate: () => void refresh() };
}
