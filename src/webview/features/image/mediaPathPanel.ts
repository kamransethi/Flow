/**
 * mediaPathPanel.ts — the shared "where to store media" config panel.
 *
 * Both the image-drop dialog (`confirmation.ts`) and the file-drop dialog
 * (`fileDropConfirmation.ts`) present the same inset panel: a "Media Path Base"
 * `<select>` + a "Media Path (subfolder name)" `<input>`. They previously each
 * inlined a near-identical `innerHTML` block that had already drifted (different
 * option sets, hints, and disable behaviour). This builder is the single source
 * for that panel; callers vary it through options rather than by copy-paste.
 *
 * DOM contract (kept stable for existing tests): the select has id
 * `path-base-select` and the input has id `media-path-input`; both are shared
 * `ui-field` rows inside one wrapper.
 */

import { createField, createInput, createSelect } from "../../core/uiDomFields";

export interface MediaPathBaseOption {
  value: string;
  label: string;
}

export interface MediaPathPanelOptions {
  /** Options for the "Media Path Base" select, in display order. */
  pathBaseOptions: MediaPathBaseOption[];
  /** Currently-selected path base (must match one option's `value`). */
  currentPathBase: string;
  /** Current subfolder name for the media-path input. */
  currentMediaPath: string;
  /** Placeholder for the media-path input. */
  mediaPathPlaceholder: string;
  /** Hint shown under the media-path input. */
  mediaPathHint: string;
  /** Optional hint shown under the path-base select (omitted when absent). */
  pathBaseHint?: string;
  /**
   * When true, the media-path input is disabled whenever the selected base is
   * `sameNameFolder` (the subfolder name is meaningless in that mode), and the
   * panel keeps it in sync as the select changes. Default: false.
   */
  disableMediaPathForSameNameFolder?: boolean;
}

export interface MediaPathPanel {
  /** The wrapper element to append to a dialog body. */
  element: HTMLElement;
  pathBaseSelect: HTMLSelectElement;
  mediaPathInput: HTMLInputElement;
}

/** Build the shared media-path config panel. */
export function buildMediaPathPanel(
  options: MediaPathPanelOptions,
): MediaPathPanel {
  const panel = document.createElement("div");
  // The shared CSS has no field-group class yet; stack the fields with the
  // dialog gap token so they match the spacing of fields built by the form.
  panel.style.display = "flex";
  panel.style.flexDirection = "column";
  panel.style.gap = "var(--dialog-gap)";

  const pathBaseSelect = createSelect({
    id: "path-base-select",
    options: options.pathBaseOptions,
    value: options.currentPathBase,
  });
  panel.appendChild(
    createField({
      label: "Save location",
      control: pathBaseSelect,
      description: options.pathBaseHint,
    }),
  );

  const mediaPathInput = createInput({
    id: "media-path-input",
    value: options.currentMediaPath,
    placeholder: options.mediaPathPlaceholder,
  });
  panel.appendChild(
    createField({
      label: "Subfolder name",
      control: mediaPathInput,
      description: options.mediaPathHint,
    }),
  );

  if (options.disableMediaPathForSameNameFolder) {
    const sync = (): void => {
      mediaPathInput.disabled = pathBaseSelect.value === "sameNameFolder";
    };
    sync();
    pathBaseSelect.addEventListener("change", sync);
  }

  return { element: panel, pathBaseSelect, mediaPathInput };
}
