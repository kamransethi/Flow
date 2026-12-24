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
export function openGitSyncDialog(
  onConfirm: (commitMessage: string) => void,
): void {
  const handle = DialogSystem.openForm({
    title: "Save to Git",
    primary: "Save",
    fields: [
      {
        name: "message",
        label: "Commit message",
        value: "docs: Save",
        placeholder: "Describe what changed…",
        required: true,
      },
    ],
    onSubmit: (values) => onConfirm(values.message.trim()),
  });

  const input = handle.dialog.querySelector<HTMLInputElement>("input")!;
  input.setSelectionRange("docs: ".length, input.value.length);
}
