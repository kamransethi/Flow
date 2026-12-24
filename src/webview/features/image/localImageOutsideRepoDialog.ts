/**
 * Dialog for handling images that live outside the repository root.
 *
 * When the user drops or pastes an image from outside the workspace,
 * they need to decide what to do:
 *   1. Edit in place (link to the absolute path — not portable)
 *   2. Copy the image into the repo at a specified folder
 *
 * The dialog remembers the user's folder preference across sessions
 * via `getRememberedFolder` / `setRememberedFolder` from imageConfirmation.ts.
 */

import { DialogSystem } from "../../core/dialogSystem";
import { createField, createInput } from "../../core/uiDomFields";
import {
  createCheckbox,
  createRadio,
  toggleInput,
} from "../../core/uiDomControls";
import { getRememberedFolder, setRememberedFolder } from "./confirmation";

export type LocalImageAction = "edit-in-place" | "copy-to-repo";

export interface LocalImageDialogResult {
  /** `"cancel"` means the user dismissed the dialog (Cancel or Escape): do not insert the image. */
  action: LocalImageAction | "cancel";
  /** The target folder (relative to workspace root). Only set for copy-to-repo. */
  targetFolder?: string;
}

/**
 * Show the "local image outside repo" dialog.
 *
 * @param imagePath  Absolute path to the source image
 * @param defaultFolder  Default folder to pre-fill (overridden by remembered preference)
 */
export async function showLocalImageOutsideRepoDialog(
  imagePath: string,
  defaultFolder?: string,
): Promise<LocalImageDialogResult> {
  const content = document.createElement("div");

  const description = document.createElement("p");
  description.className = "ui-dialog-message";
  description.textContent = `This image is outside the workspace: ${imagePath}`;
  content.appendChild(description);

  const makeRadio = (
    value: LocalImageAction,
    labelText: string,
  ): { wrapper: HTMLLabelElement; radio: HTMLInputElement } => {
    const wrapper = createRadio({
      label: labelText,
      name: "local-image-action",
      value,
      checked: value === "edit-in-place",
    });
    return { wrapper, radio: toggleInput(wrapper) };
  };

  const { wrapper: editRow, radio: editRadio } = makeRadio(
    "edit-in-place",
    "Link to original location (not portable)",
  );
  const { wrapper: copyRow, radio: copyRadio } = makeRadio(
    "copy-to-repo",
    "Copy image into the workspace",
  );

  const folderInput = createInput({
    id: "copy-image-folder-input",
    placeholder: "media",
    value: getRememberedFolder() ?? defaultFolder ?? "",
  });
  const folderField = createField({
    label: "Workspace folder",
    control: folderInput,
  });

  const rememberRow = createCheckbox({
    id: "remember-local-choice",
    label: "Remember this folder",
  });
  const rememberCheckbox = toggleInput(rememberRow);

  // A plain block wrapper: `hidden` on the flex field or label would be
  // overridden by their `display` rules.
  const copyOptions = document.createElement("div");
  copyOptions.append(folderField, rememberRow);

  const updateUi = (): void => {
    copyOptions.hidden = !copyRadio.checked;
  };
  editRadio.addEventListener("change", updateUi);
  copyRadio.addEventListener("change", updateUi);
  updateUi();

  content.append(editRow, copyRow, copyOptions);

  let outcome: LocalImageDialogResult = { action: "cancel" };
  const handle = DialogSystem.openForm({
    title: "Insert image from outside the workspace",
    body: content,
    primary: "Insert image",
    onSubmit: () => {
      if (!copyRadio.checked) {
        outcome = { action: "edit-in-place" };
        return;
      }
      const folder = folderInput.value.trim();
      if (rememberCheckbox.checked && folder) {
        setRememberedFolder(folder);
      }
      outcome = { action: "copy-to-repo", targetFolder: folder || undefined };
    },
  });

  const result = await handle.result;
  return result ? outcome : { action: "cancel" };
}
