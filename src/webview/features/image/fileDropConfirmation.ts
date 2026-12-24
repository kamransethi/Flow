/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

import { DialogSystem } from "../../core/dialogSystem";
import { createIcon } from "../../core/uiDomButtons";
import { createCheckbox, toggleInput } from "../../core/uiDomControls";
import { buildMediaPathPanel } from "./mediaPathPanel";
import {
  getSessionMediaPathBase,
  getSessionMediaPath,
  setSessionMediaPathBase,
  setSessionMediaPath,
  getConfiguredMediaPathBase,
  getConfiguredMediaPath,
} from "./confirmation";

/**
 * File Drop Confirmation Dialog
 *
 * Shown when non-image files (or mixed image+file) are dropped onto the editor.
 * Reuses the same path configuration UI as the image drop dialog.
 * All dropped files are saved to the configured media folder and inserted
 * as a bulleted list of markdown links at the drop position.
 */

interface FileDropOptions {
  targetFolder: string;
  rememberChoice: boolean;
  mediaPathBase?: string;
  mediaPath?: string;
}

const FILE_ICONS: Record<string, string> = {
  pdf: "file-pdf",
  zip: "file-zip",
  tar: "file-zip",
  gz: "file-zip",
  rar: "file-zip",
  "7z": "file-zip",
  json: "file-code",
  xml: "file-code",
  html: "file-code",
  htm: "file-code",
  mp3: "file-media",
  wav: "file-media",
  mp4: "file-media",
  mov: "file-media",
  avi: "file-media",
  mkv: "file-media",
  png: "file-media",
  jpg: "file-media",
  jpeg: "file-media",
  gif: "file-media",
  svg: "file-media",
  webp: "file-media",
};

/** Codicon name for a filename, chosen by extension. */
function getFileIcon(fileName: string): string {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  return FILE_ICONS[ext] ?? "file";
}

/**
 * Show confirmation dialog for mixed/non-image file drop.
 *
 * @param files - All files being dropped (images and non-images).
 * @returns Options chosen by the user, or null if cancelled.
 */
export async function confirmFileDrop(
  files: File[],
): Promise<FileDropOptions | null> {
  const currentMediaPathBase =
    getSessionMediaPathBase() ||
    getConfiguredMediaPathBase() ||
    "relativeToDocument";
  const currentMediaPath =
    getSessionMediaPath() || getConfiguredMediaPath() || "media";

  const count = files.length;
  const plural = count > 1 ? "s" : "";

  const content = document.createElement("div");

  const fileList = document.createElement("ul");
  fileList.className = "file-list";
  for (const f of files) {
    const item = document.createElement("li");
    item.className = "file-item";
    const iconWrap = document.createElement("span");
    iconWrap.className = "file-item-icon";
    iconWrap.appendChild(createIcon(getFileIcon(f.name)));
    const name = document.createElement("span");
    name.className = "file-item-name";
    name.textContent = f.name;
    item.append(iconWrap, name);
    fileList.appendChild(item);
  }
  content.appendChild(fileList);

  const {
    element: panel,
    pathBaseSelect,
    mediaPathInput,
  } = buildMediaPathPanel({
    pathBaseOptions: [
      {
        value: "relativeToDocument",
        label: "Relative to document folder",
      },
      {
        value: "sameNameFolder",
        label: "Same-name folder (next to document)",
      },
      { value: "workspaceFolder", label: "Relative to workspace root" },
    ],
    currentPathBase: currentMediaPathBase,
    currentMediaPath,
    mediaPathPlaceholder: "e.g., media, assets/files",
    mediaPathHint:
      'Used only with "Relative to document" or "Workspace root" options',
  });
  content.appendChild(panel);

  const rememberRow = createCheckbox({
    id: "remember-choice",
    label: "Use these settings next time",
  });
  const rememberCheckbox = toggleInput(rememberRow);
  content.appendChild(rememberRow);

  let outcome: FileDropOptions | null = null;
  const handle = DialogSystem.openForm({
    title: `Save ${count} file${plural}`,
    body: content,
    primary: `Save file${plural}`,
    onSubmit: () => {
      const remember = rememberCheckbox.checked;
      const newMediaPathBase = pathBaseSelect.value;
      const newMediaPath = mediaPathInput.value.trim() || "media";

      if (
        remember ||
        newMediaPathBase !== currentMediaPathBase ||
        newMediaPath !== currentMediaPath
      ) {
        setSessionMediaPathBase(newMediaPathBase);
        setSessionMediaPath(newMediaPath);
      }

      outcome = {
        targetFolder: newMediaPath,
        rememberChoice: remember,
        mediaPathBase: newMediaPathBase,
        mediaPath: newMediaPath,
      };
    },
  });

  mediaPathInput.focus();
  mediaPathInput.select();

  const result = await handle.result;
  return result ? outcome : null;
}
