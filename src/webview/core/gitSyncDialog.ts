/**
 * gitSyncDialog.ts — "Save to Git" commit-message dialog.
 *
 * The only webview-side UI the Save to Git feature needs (spec
 * specs/superpowers/specs/2026-08-16-save-to-git-design.md §4b). Everything
 * after this dialog confirms is handled by the extension host.
 */

import { DialogSystem } from "./dialogSystem";

/**
 * Open the commit-message dialog. Calls `onConfirm` with the trimmed
 * message when the user confirms with a non-empty message; the primary stays
 * disabled (with a hint) until there is one.

 */
export interface GitSyncDialogOptions {
  title?: string;
  fieldLabel?: string;
  primary?: string;
  defaultMessage?: string;
}

export function openGitSyncDialog(
  onConfirm: (commitMessage: string) => void,
  options: GitSyncDialogOptions = {},
): void {
  const defaultMessage = options.defaultMessage ?? "docs: Save";
  const handle = DialogSystem.openForm({
    title: options.title ?? "Save to Git",
    primary: options.primary ?? "Save",
    fields: [
      {
        name: "message",
        label: options.fieldLabel ?? "Commit message",
        value: defaultMessage,
        placeholder: "Describe what changed…",
        required: true,
      },
    ],
    onSubmit: (values) => onConfirm(values.message.trim()),
  });

  const input = handle.dialog.querySelector<HTMLInputElement>("input")!;
  const keepPrefix = defaultMessage.startsWith("docs: ");
  input.setSelectionRange(
    keepPrefix ? "docs: ".length : defaultMessage.length,
    input.value.length,
  );
}
