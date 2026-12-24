/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

import { DialogSystem } from "../../core/dialogSystem";
import { createCheckbox, toggleInput } from "../../core/uiDomControls";
import { buildMediaPathPanel } from "./mediaPathPanel";
import { registerSettingsListener } from "../../core/featureRegistry";
import {
  generateImageName,
  sanitizeImageFilenameStem,
  type ImageSourceType,
} from "./imageNaming";

export { sanitizeImageFilenameStem };

/**
 * Image Drop Confirmation Dialog
 *
 * Shows a confirmation dialog when images are dropped, allowing users to:
 * - Choose where to save images
 * - Configure media path base and media path
 * - Rename any image before it is saved
 * - Cancel the operation
 * - Remember their choice for the session
 */

interface ImageDropOptions {
  targetFolder: string;
  rememberChoice: boolean;
  mediaPathBase?: string;
  mediaPath?: string;
  /** Final filename per input file, same order/length as the `files` array passed in. */
  fileNames: string[];
}

/**
 * Compute the default filename the current auto-naming pipeline would produce
 * for a given source file. `generateImageName`'s dimensions parameter is
 * unused today, so a placeholder is safe here even though real dimensions
 * aren't known until after any resize decision made later in `insertImage`.
 */
export function computeDefaultImageName(
  originalName: string,
  source: ImageSourceType,
): string {
  return generateImageName(originalName, source, { width: 0, height: 0 });
}

/**
 * Return the indices of every name in `names` that collides (case-insensitively,
 * after filename-stem sanitization) with another name in the array.
 */
export function findDuplicateImageNames(names: string[]): Set<number> {
  const keyOf = (name: string): string => {
    const dotIndex = name.lastIndexOf(".");
    const stem = dotIndex > 0 ? name.slice(0, dotIndex) : name;
    const ext = dotIndex > 0 ? name.slice(dotIndex + 1) : "";
    return `${sanitizeImageFilenameStem(stem).toLowerCase()}.${ext.toLowerCase()}`;
  };

  const seen = new Map<string, number[]>();
  names.forEach((name, index) => {
    const key = keyOf(name);
    const indices = seen.get(key) ?? [];
    indices.push(index);
    seen.set(key, indices);
  });

  const duplicates = new Set<number>();
  for (const indices of seen.values()) {
    if (indices.length > 1) {
      indices.forEach((i) => duplicates.add(i));
    }
  }
  return duplicates;
}

/** One image awaiting save in the rename dialog. */
interface PendingImageRow {
  file: File;
  defaultName: string;
  currentName: string;
  previewUrl: string;
}

/**
 * Session storage for config changes
 */
let sessionMediaPathBase: string | null = null;
let sessionMediaPath: string | null = null;

export function getSessionMediaPathBase(): string | null {
  return sessionMediaPathBase;
}

export function setSessionMediaPathBase(value: string | null): void {
  sessionMediaPathBase = value;
}

export function getSessionMediaPath(): string | null {
  return sessionMediaPath;
}

export function setSessionMediaPath(value: string | null): void {
  sessionMediaPath = value;
}

// ── Configured media/image path mirrors ──────────────────────────────────
// Spec 105 (webview-architecture-consolidation) User Story 4: these used to
// read `window.mediaPath`/`window.mediaPathBase`/`window.imagePath`
// directly. `EditorState.settings.*` is the canonical value (set by
// webviewSettings.ts); this module keeps a mirror via
// `setConfiguredMediaSettings` (same pattern as the session overrides
// above) since drag/drop and paste handlers here and in `dragDrop.ts`/
// `fileDropConfirmation.ts` don't hold an `EditorState` reference.
let configuredMediaPathBase: string | undefined;
let configuredMediaPath: string | undefined;
let configuredImagePath: string | undefined;

/** Keeps the configured path mirrors in sync (called by the settings listener below). */
export function setConfiguredMediaSettings(settings: {
  mediaPathBase?: string;
  mediaPath?: string;
  imagePath?: string;
}): void {
  configuredMediaPathBase = settings.mediaPathBase;
  configuredMediaPath = settings.mediaPath;
  configuredImagePath = settings.imagePath;
}

registerSettingsListener("mediaConfirmation", (message, settings) => {
  if (
    typeof message.imagePath === "string" ||
    typeof message.mediaPath === "string" ||
    typeof message.mediaPathBase === "string"
  ) {
    setConfiguredMediaSettings({
      imagePath: settings.imagePath,
      mediaPath: settings.mediaPath,
      mediaPathBase: settings.mediaPathBase,
    });
  }
});

export function getConfiguredMediaPathBase(): string | undefined {
  return configuredMediaPathBase;
}

export function getConfiguredMediaPath(): string | undefined {
  return configuredMediaPath;
}

export function getConfiguredImagePath(): string | undefined {
  return configuredImagePath;
}

/**
 * Show confirmation dialog for image drop/paste.
 *
 * Lets the user choose the destination folder AND, for each image in the
 * batch, review a thumbnail and rename it before anything is saved.
 * Returns null if the user cancels, otherwise the chosen folder plus a
 * `fileNames` array (same order/length as `files`) with the final name for
 * each image.
 */
export async function confirmImageDrop(
  files: File[],
  source: ImageSourceType,
): Promise<ImageDropOptions | null> {
  const fileCount = files.length;

  // Get current settings (use session overrides if available)
  const currentMediaPathBase =
    sessionMediaPathBase ||
    getConfiguredMediaPathBase() ||
    "relativeToDocument";
  const currentMediaPath =
    sessionMediaPath || getConfiguredMediaPath() || "media";

  const rows: PendingImageRow[] = files.map((file) => {
    const defaultName = computeDefaultImageName(file.name, source);
    return {
      file,
      defaultName,
      currentName: defaultName,
      previewUrl: URL.createObjectURL(file),
    };
  });

  const revokePreviews = () => {
    rows.forEach((row) => URL.revokeObjectURL(row.previewUrl));
  };

  const nameKey = (index: number): string => `name${index}`;
  const plural = fileCount > 1 ? "s" : "";

  const rememberRow = createCheckbox({
    id: "remember-choice",
    label: "Use these settings next time",
  });
  const rememberCheckbox = toggleInput(rememberRow);

  const {
    element: panel,
    pathBaseSelect,
    mediaPathInput,
  } = buildMediaPathPanel({
    pathBaseOptions: [
      { value: "relativeToDocument", label: "Relative to document folder" },
      {
        value: "sameNameFolder",
        label: "Same-name folder (next to document)",
      },
    ],
    currentPathBase: currentMediaPathBase,
    currentMediaPath,
    mediaPathPlaceholder: "e.g., media, assets/images",
    pathBaseHint: "Choose where your media files will be stored",
    mediaPathHint:
      'Subfolder name used when "Relative to document folder" is selected',
    disableMediaPathForSameNameFolder: true,
  });

  let outcome: ImageDropOptions | null = null;
  const handle = DialogSystem.openForm({
    title: `Save ${fileCount} image${plural}`,
    size: "lg",
    primary: `Save image${plural}`,
    fields: rows.map((row, index) => ({
      name: nameKey(index),
      label: fileCount > 1 ? `File name for image ${index + 1}` : "File name",
      value: row.currentName,
      required: true,
    })),
    validate: (values) => {
      const names = rows.map((_, index) => values[nameKey(index)] ?? "");
      const duplicates = findDuplicateImageNames(names);
      const errors: Record<string, string> = {};
      names.forEach((name, index) => {
        if (sanitizeImageFilenameStem(name) === "") {
          errors[nameKey(index)] = "Enter a file name.";
        } else if (duplicates.has(index)) {
          errors[nameKey(index)] = "This name is already used in this batch.";
        }
      });
      return errors;
    },
    onSubmit: (values) => {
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
        fileNames: rows.map((_, index) => values[nameKey(index)]),
      };
    },
  });

  // Fields render after the body, so the path settings and the remember
  // checkbox are appended once the name fields exist; each name field gets
  // its thumbnail beside it.
  const bodyEl = handle.dialog.querySelector<HTMLElement>(".ui-dialog-body")!;
  const fieldEls = Array.from(
    bodyEl.querySelectorAll<HTMLElement>(".ui-field"),
  );
  const inputs = fieldEls.map((fieldEl) =>
    fieldEl.querySelector<HTMLInputElement>("input")!,
  );
  const renameList = document.createElement("ul");
  renameList.className = "image-rename-list";
  fieldEls.forEach((fieldEl, index) => {
    const li = document.createElement("li");
    li.className = "image-rename-row";
    const thumb = document.createElement("img");
    thumb.className = "image-rename-thumb";
    thumb.src = rows[index].previewUrl;
    thumb.alt = "";
    fieldEl.classList.add("image-rename-field");
    li.append(thumb, fieldEl);
    renameList.appendChild(li);
  });
  bodyEl.append(renameList, panel, rememberRow);

  const selectStem = (input: HTMLInputElement): void => {
    // Select the stem only so typing replaces the name but keeps the extension.
    const dotIndex = input.value.lastIndexOf(".");
    input.setSelectionRange(0, dotIndex > 0 ? dotIndex : input.value.length);
  };
  inputs.forEach((input, index) => {
    input.addEventListener("focus", () => selectStem(input));
    input.addEventListener("blur", () => {
      const dotIndex = input.value.lastIndexOf(".");
      const stem = dotIndex > 0 ? input.value.slice(0, dotIndex) : input.value;
      const ext = dotIndex > 0 ? input.value.slice(dotIndex) : "";
      const sanitizedStem = sanitizeImageFilenameStem(stem);
      if (sanitizedStem && `${sanitizedStem}${ext}` !== input.value) {
        input.value = `${sanitizedStem}${ext}`;
        rows[index].currentName = input.value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
  });

  if (inputs[0]) {
    inputs[0].focus();
    selectStem(inputs[0]);
  } else {
    mediaPathInput.focus();
    mediaPathInput.select();
  }

  try {
    const result = await handle.result;
    return result ? outcome : null;
  } finally {
    revokePreviews();
  }
}

/**
 * Session storage for user's folder preference
 */
let rememberedFolder: string | null = null;

export function getRememberedFolder(): string | null {
  return rememberedFolder;
}

export function setRememberedFolder(folder: string | null): void {
  rememberedFolder = folder;
}

/**
 * Get the default image path from VS Code settings
 * Falls back to 'images' if setting is not available
 */
export function getDefaultImagePath(): string {
  return getConfiguredImagePath() ?? "images";
}
