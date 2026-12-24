/**
 * confirmDestructive.ts — modal confirmation for destructive Settings actions
 * (removing a stored credential, deleting or resetting prompts, discarding a
 * draft). Routes through `DialogSystem.confirm` so the final confirm is the
 * solid red button; cancel, Escape and the close button all resolve `false`.
 */

import { DialogSystem } from "../../core/dialogSystem";

export interface ConfirmDestructiveOptions {
  title: string;
  message: string;
  /** Label of the red confirm button, e.g. "Remove". */
  confirmLabel: string;
}

export function confirmDestructive(
  options: ConfirmDestructiveOptions,
): Promise<boolean> {
  return DialogSystem.confirm({ ...options, destructive: true });
}
