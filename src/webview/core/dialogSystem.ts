/**
 * DialogSystem v2 — replaces `createModalOverlay()` from dialogFactory.ts.
 *
 * Key improvements over the factory function:
 * - ARIA attributes: role="dialog", aria-modal, aria-labelledby
 * - Focus trap: Tab/Shift-Tab containment within the dialog
 * - CSS classes instead of inline styles
 * - Consistent lifecycle: open() → DialogHandle → handle.close()
 * - Standard button factory methods
 *
 * CSS: import './dialogSystem.css' in the webview entry point.
 *
 * Deprecated surface: `open()`, `button()`, `field()` and `openPromiseDialog()` stay for
 * not-yet-migrated callers; new code uses `DialogSystem.form()` / `confirm()`.
 */

import "./dialogSystem.css";

/** Focusable element selectors for focus-trap logic. */
const FOCUSABLE =
  "button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), " +
  'textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export { lockBodyScroll } from "./dialogScrollLock";
import { lockBodyScroll } from "./dialogScrollLock";
import {
  openDialogForm,
  type DialogFormOptions,
  type FormValues,
} from "./dialogForm";

/** Get all currently focusable children of an element. */
function getFocusable(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => el.offsetParent !== null,
  );
}

/** Trap Tab/Shift-Tab within `container`. Returns cleanup function. */
function trapFocus(container: HTMLElement): () => void {
  const handler = (e: KeyboardEvent) => {
    if (e.key !== "Tab") return;
    const focusable = getFocusable(container);
    if (focusable.length === 0) {
      e.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey) {
      if (document.activeElement === first) {
        e.preventDefault();
        last.focus();
      }
    } else {
      if (document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };
  container.addEventListener("keydown", handler);
  return () => container.removeEventListener("keydown", handler);
}

/** Return value of `DialogSystem.open()`. */
export interface DialogHandle {
  /** The backdrop overlay element. */
  readonly overlay: HTMLElement;
  /** The dialog box element — append custom content here. */
  readonly dialog: HTMLElement;
  /** Imperatively close and remove the dialog. */
  close(): void;
}

export interface DialogOptions {
  /**
   * Title shown at the top of the dialog; also used as `aria-labelledby`.
   * Pass an empty string to omit the title element.
   */
  title?: string;
  /** Callback when the user dismisses via backdrop or Escape. */
  onClose?: () => void;
  /** Extra CSS classes to add to `.dialog`. */
  dialogClass?: string;
  /** Size variant: 'sm' | 'lg'. Default is the base `.dialog` width. */
  size?: "sm" | "lg";
  /**
   * Where to autofocus after opening. Default: first focusable child.
   * Pass `false` to skip autofocus.
   */
  autofocus?: HTMLElement | false;
}

let _idCounter = 0;
const nextId = () => `flow-dlg-${++_idCounter}`;

/**
 * Open a modal dialog. Returns a `DialogHandle` to append content and close it.
 *
 * Usage:
 * ```ts
 * const handle = DialogSystem.open({ title: 'Rename file', onClose: () => handle.close() });
 * handle.dialog.appendChild(myContent);
 * handle.dialog.querySelector('.dialog-actions')!.appendChild(
 *   DialogSystem.button('primary', 'Rename', () => { doRename(); handle.close(); })
 * );
 * ```
 */
export const DialogSystem = {
  /**
   * Flow form dialog on a native `<dialog>`: the preferred way to open a modal.
   * Resolves with the field values, or null when cancelled.
   */
  form(options: DialogFormOptions): Promise<FormValues | null> {
    return openDialogForm(options).result;
  },

  /** Same as `form()` but returns the handle (dialog element, result, close). */
  openForm: openDialogForm,

  /** Confirmation dialog. Resolves true on confirm. Pass `destructive` for a red confirm. */
  async confirm(options: {
    title: string;
    message: string;
    confirmLabel: string;
    destructive?: boolean;
    cancel?: string;
  }): Promise<boolean> {
    const r = await openDialogForm({
      title: options.title,
      body: options.message,
      size: "sm",
      cancel: options.cancel,
      ...(options.destructive
        ? { destructive: { confirmLabel: options.confirmLabel } }
        : { primary: options.confirmLabel }),
    }).result;
    return r !== null;
  },

  /**
   * Open a new modal dialog.
   */
  open(options: DialogOptions = {}): DialogHandle {
    const titleId = nextId();
    const triggerEl = document.activeElement as HTMLElement | null;

    // ── Overlay ──────────────────────────────────────────────────────────────
    const overlay = document.createElement("div");
    overlay.className = "overlay";

    // ── Dialog box ───────────────────────────────────────────────────────────
    const dialog = document.createElement("div");
    dialog.className = `dialog${options.size ? ` dialog-${options.size}` : ""}${options.dialogClass ? ` ${options.dialogClass}` : ""}`;
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("tabindex", "-1");
    if (options.title) {
      dialog.setAttribute("aria-labelledby", titleId);
    }

    // ── Title ─────────────────────────────────────────────────────────────────
    if (options.title) {
      const h3 = document.createElement("h3");
      h3.id = titleId;
      h3.className = "dialog-title";
      h3.textContent = options.title;
      dialog.appendChild(h3);
    }

    // ── Body placeholder ──────────────────────────────────────────────────────
    const body = document.createElement("div");
    body.className = "dialog-body";
    dialog.appendChild(body);

    // ── Actions row ───────────────────────────────────────────────────────────
    const actions = document.createElement("div");
    actions.className = "dialog-actions";
    dialog.appendChild(actions);

    overlay.appendChild(dialog);

    // ── Focus trap ────────────────────────────────────────────────────────────
    const removeTrap = trapFocus(dialog);

    // ── Background scroll lock ───────────────────────────────────────────────
    const unlockScroll = lockBodyScroll();

    // ── Dismiss helpers ───────────────────────────────────────────────────────
    let closed = false;
    const doClose = () => {
      if (closed) return;
      closed = true;
      removeTrap();
      unlockScroll();
      overlay.remove();
      if (triggerEl && typeof triggerEl.focus === "function") {
        triggerEl.focus();
      }
      options.onClose?.();
    };

    // Note: clicking the backdrop intentionally does NOT close the dialog —
    // users were accidentally dismissing dialogs (and losing in-progress
    // input) with stray clicks outside the dialog box. Use the dialog's
    // Cancel/Close button or Escape instead.

    // Escape key (capture phase so it runs before inner handlers)
    overlay.addEventListener(
      "keydown",
      (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          doClose();
        }
      },
      true,
    );

    document.body.appendChild(overlay);

    // ── Autofocus ─────────────────────────────────────────────────────────────
    if (options.autofocus === false) {
      // caller opts out
    } else if (options.autofocus) {
      options.autofocus.focus();
    } else {
      const first = getFocusable(dialog)[0];
      if (first) {
        first.focus();
      } else {
        dialog.focus();
      }
    }

    const handle: DialogHandle = {
      overlay,
      dialog,
      close: doClose,
    };

    return handle;
  },

  /**
   * Create a standard button element with a `btn` class.
   *
   * @param variant  'primary' | 'secondary' | 'danger' | 'ghost'
   * @param label    Button text
   * @param onClick  Click handler
   */
  button(
    variant: "primary" | "secondary" | "danger" | "ghost",
    label: string,
    onClick: () => void,
  ): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `btn btn-${variant}`;
    btn.textContent = label;
    btn.addEventListener("click", onClick);
    return btn;
  },

  /**
   * Create a labelled text input wrapped in a `.field` div.
   *
   * @param label    Field label text
   * @param options  Optional `id`, `placeholder`, `value`, `hint`
   */
  field(
    label: string,
    options: {
      id?: string;
      placeholder?: string;
      value?: string;
      hint?: string;
    } = {},
  ): { field: HTMLElement; input: HTMLInputElement } {
    const fieldEl = document.createElement("div");
    fieldEl.className = "field";

    const id = options.id ?? nextId();

    const labelEl = document.createElement("label");
    labelEl.className = "field-label";
    labelEl.htmlFor = id;
    labelEl.textContent = label;
    fieldEl.appendChild(labelEl);

    const input = document.createElement("input");
    input.className = "input";
    input.type = "text";
    input.id = id;
    if (options.placeholder) input.placeholder = options.placeholder;
    if (options.value) input.value = options.value;
    fieldEl.appendChild(input);

    if (options.hint) {
      const hint = document.createElement("span");
      hint.className = "field-hint";
      hint.textContent = options.hint;
      fieldEl.appendChild(hint);
    }

    return { field: fieldEl, input };
  },
};

/**
 * Query a required section of a DialogSystem dialog.
 * Throws a descriptive error instead of silently returning undefined
 * if the selector is not found (e.g. after a DialogSystem API change).
 */
export function requireDialogSection(
  dialog: HTMLElement,
  selector: string,
): HTMLElement {
  const el = dialog.querySelector<HTMLElement>(selector);
  if (!el) throw new Error(`Dialog section not found: ${selector}`);
  return el;
}

/** Controller handed to the `openPromiseDialog` build callback. */
export interface PromiseDialogController<T> {
  /** The dialog box element. */
  readonly dialog: HTMLElement;
  /** The `.dialog-body` container — append content here. */
  readonly body: HTMLElement;
  /** The `.dialog-actions` row — append buttons here. */
  readonly actions: HTMLElement;
  /**
   * Close the dialog and resolve the promise with `value`. Idempotent — the
   * first call wins; later calls (and Escape/close afterwards) are no-ops.
   */
  settle(value: T): void;
}

export interface PromiseDialogOptions<T> extends DialogOptions {
  /**
   * Value the promise resolves to when the dialog is dismissed without an
   * explicit `settle()` (Escape, or the close button) — typically the "cancel"
   * outcome (e.g. `null`).
   */
  defaultValue: T;
  /**
   * Optional cleanup run exactly once when the dialog settles by *any* path
   * (button, Escape, or close) — e.g. revoking object URLs for previews.
   */
  onCleanup?: () => void;
}

/**
 * Open a modal dialog that resolves a Promise, folding the "settle exactly
 * once + close + resolve, with a default on dismissal" scaffold that every
 * imperative confirmation dialog otherwise hand-rolls (a `resolved`/`settled`
 * boolean guarding an `onClose` handler).
 *
 * The `build` callback receives a {@link PromiseDialogController} to populate
 * the body/actions and call `settle(value)` from button handlers.
 *
 * ```ts
 * const choice = await openPromiseDialog<"ok" | null>(
 *   { title: "Confirm", defaultValue: null },
 *   ({ body, actions, settle }) => {
 *     body.textContent = "Proceed?";
 *     actions.appendChild(DialogSystem.button("ghost", "Cancel", () => settle(null)));
 *     actions.appendChild(DialogSystem.button("primary", "OK", () => settle("ok")));
 *   },
 * );
 * ```
 */
export function openPromiseDialog<T>(
  options: PromiseDialogOptions<T>,
  build: (controller: PromiseDialogController<T>) => void,
): Promise<T> {
  // Any caller-supplied `onClose` is intentionally ignored: dismissal resolves
  // with `defaultValue` instead. The explicit `onClose` handed to
  // DialogSystem.open() below overrides whatever is spread from dialogOptions.
  const { defaultValue, onCleanup, ...dialogOptions } = options;
  return new Promise<T>((resolve) => {
    let settled = false;
    const finish = (value: T): void => {
      if (settled) return;
      settled = true;
      onCleanup?.();
      resolve(value);
    };

    const handle = DialogSystem.open({
      ...dialogOptions,
      onClose: () => {
        // Escape / close button: resolve with the default (cancel) outcome.
        // settle() flips `settled` before calling handle.close(), so this is a
        // no-op when the caller settled explicitly.
        finish(defaultValue);
      },
    });

    const body = requireDialogSection(handle.dialog, ".dialog-body");
    const actions = requireDialogSection(handle.dialog, ".dialog-actions");

    build({
      dialog: handle.dialog,
      body,
      actions,
      settle(value: T) {
        if (settled) return;
        finish(value);
        handle.close();
      },
    });
  });
}
