/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * Image Rename Dialog
 *
 * Provides a simple input dialog for renaming images.
 * The actual rename operation is handled by the extension.
 */

import { MessageType } from "../../../shared/messageTypes";
import { DialogSystem } from "../../core/dialogSystem";
import { createButton } from "../../core/uiDomButtons";
import { createInlineStatus } from "../../core/uiDomFields";

interface VsCodeApi {
  postMessage(message: unknown): void;
}

type ReferenceRow = {
  fsPath: string;
  matches: Array<{ line: number; text: string }>;
};
type ReferencePayload = {
  currentFileCount: number;
  otherFiles: ReferenceRow[];
  error?: string;
};

/**
 * Extract filename without extension from a path
 */
function getFilenameWithoutExt(path: string): string {
  const filename = path.split("/").pop() || path;
  return filename.replace(/\.[^.]+$/, "");
}

/**
 * Get the file extension from a path
 */
function getExtension(path: string): string {
  const match = path.match(/\.([^.]+)$/);
  return match ? match[1] : "";
}

function sanitizeName(name: string): string {
  return name
    .replace(/[^a-zA-Z0-9-_]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function pluralFiles(count: number): string {
  return `${count} other file${count === 1 ? "" : "s"}`;
}

/**
 * Build the "where is this image used" block. Starts as a loading status and
 * is filled in when the host answers; hidden when nothing else uses the image.
 */
function buildImpactSection(
  imagePath: string,
  vscodeApi: VsCodeApi,
): HTMLElement {
  const root = document.createElement("div");
  root.id = "rename-impact";

  const getImageReferences = (window as any).getImageReferences as
    ((path: string) => Promise<unknown>) | undefined;
  if (typeof getImageReferences !== "function" || !imagePath) {
    root.hidden = true;
    return root;
  }

  root.appendChild(createInlineStatus("saving", "Checking references…"));

  getImageReferences(imagePath)
    .then((result) => {
      const payload = result as Partial<ReferencePayload>;
      const otherFiles = Array.isArray(payload.otherFiles)
        ? (payload.otherFiles as ReferenceRow[])
        : [];
      const currentFileCount =
        typeof payload.currentFileCount === "number"
          ? payload.currentFileCount
          : 0;

      root.replaceChildren();
      if (otherFiles.length === 0 && currentFileCount <= 1) {
        root.hidden = true;
        return;
      }

      if (currentFileCount > 1) {
        const row = document.createElement("p");
        row.id = "rename-impact-current-file";
        row.className = "ui-dialog-message";
        row.textContent = `Also used ${currentFileCount} times in this file.`;
        root.appendChild(row);
      }

      if (otherFiles.length > 0) {
        root.appendChild(renderOtherFiles(otherFiles, vscodeApi));
      }
    })
    .catch((error) => {
      console.warn("[Flow] Failed to fetch image references:", error);
      root.replaceChildren(
        createInlineStatus("error", "References are unavailable."),
      );
    });

  return root;
}

function renderOtherFiles(
  otherFiles: ReferenceRow[],
  vscodeApi: VsCodeApi,
): HTMLElement {
  const details = document.createElement("details");
  details.id = "rename-impact-other-files";

  const summary = document.createElement("summary");
  summary.textContent = `Referenced in ${pluralFiles(otherFiles.length)}`;
  details.appendChild(summary);

  const list = document.createElement("ul");
  list.className = "dialog-list";
  for (const fileRef of otherFiles) {
    const firstMatch = fileRef.matches?.[0];
    const firstLine =
      typeof firstMatch?.line === "number" ? firstMatch.line + 1 : 1;
    const more = (fileRef.matches?.length ?? 0) - 1;

    const item = document.createElement("li");
    const label = document.createElement("div");
    label.textContent = `${fileRef.fsPath} (line ${firstLine}${more > 0 ? `, +${more} more` : ""})`;
    label.title = fileRef.fsPath;
    item.appendChild(label);

    for (const [text, openToSide] of [
      ["Open", false],
      ["Open to the side", true],
    ] as const) {
      item.appendChild(
        createButton({
          label: text,
          variant: "ghost",
          size: "sm",
          onClick: () =>
            vscodeApi.postMessage({
              type: MessageType.OPEN_FILE_AT_LOCATION,
              fsPath: fileRef.fsPath,
              line: firstLine,
              openToSide,
            }),
        }),
      );
    }
    list.appendChild(item);
  }
  details.appendChild(list);
  return details;
}

/**
 * Show the image rename dialog. The rename itself is performed by the
 * extension host; this only collects the new name and posts the request.
 */
export function showImageRenameDialog(
  img: HTMLImageElement,
  vscodeApi: VsCodeApi,
): void {
  // Get the current image path from data-markdown-src or src
  const imagePath =
    img.getAttribute("data-markdown-src") || img.getAttribute("src") || img.src;

  // Don't allow renaming external images
  if (
    imagePath.startsWith("http://") ||
    imagePath.startsWith("https://") ||
    imagePath.startsWith("data:")
  ) {
    console.warn("[Flow] Cannot rename external images");
    return;
  }

  const currentName = getFilenameWithoutExt(imagePath);
  const extension = getExtension(imagePath);

  const impact = buildImpactSection(imagePath, vscodeApi);

  const handle = DialogSystem.openForm({
    title: "Rename image",
    size: "sm",
    body: impact,
    primary: "Rename",
    pendingLabel: "Checking for a name collision…",
    fields: [
      {
        name: "newName",
        label: "New file name (without extension)",
        value: currentName,
        hint: `Extension: .${extension}`,
        required: true,
      },
    ],
    validate: (values) =>
      sanitizeName(values.newName.trim()) === ""
        ? { newName: "Use letters, numbers, hyphens or underscores." }
        : null,
    onSubmit: async (values) => {
      const sanitizedName = sanitizeName(values.newName.trim());
      if (values.newName.trim() === currentName) return;

      let allowOverwrite = false;
      const checkImageRename = (window as any).checkImageRename as
        ((oldPath: string, newName: string) => Promise<unknown>) | undefined;
      if (typeof checkImageRename === "function") {
        const result = (await checkImageRename(
          imagePath,
          sanitizedName,
        )) as any;
        if (result && result.exists === true) {
          const existing =
            typeof result.newFilename === "string" && result.newFilename
              ? result.newFilename
              : `${sanitizedName}${extension ? `.${extension}` : ""}`;
          const overwrite = await DialogSystem.confirm({
            title: "Overwrite existing file",
            message: `A file named ${existing} already exists. Overwriting it cannot be undone.`,
            confirmLabel: "Overwrite",
            destructive: true,
          });
          if (!overwrite) {
            throw new Error(`${existing} already exists. Choose another name.`);
          }
          allowOverwrite = true;
        }
      }

      vscodeApi.postMessage({
        type: MessageType.RENAME_IMAGE,
        oldPath: imagePath,
        newName: sanitizedName,
        updateAllReferences: true,
        allowOverwrite,
      });
    },
  });

  // Keep key and pointer events from reaching ProseMirror handlers.
  handle.dialog.setAttribute("contenteditable", "false");
  const stopEventLeak = (event: Event) => event.stopPropagation();
  for (const eventName of [
    "click",
    "mousedown",
    "mouseup",
    "keydown",
    "keypress",
    "keyup",
  ]) {
    handle.dialog.addEventListener(eventName, stopEventLeak);
  }

  const input = handle.dialog.querySelector<HTMLInputElement>("input");
  if (input) {
    for (const eventName of ["beforeinput", "input", "paste"]) {
      input.addEventListener(eventName, stopEventLeak);
    }
    input.select();
  }
}
