/**
 * Handles on the parts of a `DialogSystem.openForm` dialog for flows that need
 * more than a flat field list: free-form body content interleaved with declared
 * fields, a primary whose label changes between modes, a Cancel that disappears
 * once the work is done. (Re-validating is `handle.revalidate()`; a read-only
 * dialog is `mode: "info"`.)
 *
 * It reads the dialog's DOM contract (footer order [Cancel] [Secondary] [Primary],
 * declared fields as direct children of the body) rather than re-implementing
 * the dialog.
 */

export interface FormParts {
  readonly cancel: HTMLButtonElement;
  readonly primary: HTMLButtonElement;
  /** Declared field roots, in declaration order, as built by the form. */
  readonly fieldRoots: readonly HTMLElement[];
  /** Change the primary's visible label (the unavailable hint reads it). */
  setPrimaryLabel(label: string): void;
}

export function getFormParts(dialog: HTMLDialogElement): FormParts {
  const end = dialog.querySelector<HTMLElement>(".ui-dialog-footer-end");
  const primary = end?.querySelector<HTMLButtonElement>(
    'button[type="submit"]',
  );
  const cancel = end?.querySelector<HTMLButtonElement>("button");
  if (!primary || !cancel) throw new Error("Not a DialogSystem form dialog");
  const fieldRoots = Array.from(
    dialog.querySelectorAll<HTMLElement>(".ui-dialog-body > .ui-field"),
  );
  return {
    cancel,
    primary,
    fieldRoots,
    setPrimaryLabel(label) {
      const node = primary.querySelector(".ui-button-label") ?? primary;
      node.textContent = label;
    },
  };
}
