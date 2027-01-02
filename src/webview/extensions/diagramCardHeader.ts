/**
 * Shared diagram/drawing card header (spec 276 FR-006/FR-007): registry
 * label, external filename chip or inline chip with the fence tooltip, and
 * the legacy inline canvas cue with Move to file.
 */

import {
  diagramCardMetadata,
  diagramFormatByFenceOrAlias,
  diagramFormatByLinkedFormat,
  diagramFormatById,
} from "../../shared/diagramFormats";
import { createButton } from "../core/uiDomButtons";

export interface DiagramCardHeaderOptions {
  formatId: string;
  mode: "inline" | "external";
  filePath?: string | null;
  fence?: string | null;
  legacy?: boolean;
  onMoveToFile?: () => void;
}

export interface DiagramCardHeaderHandle {
  header: HTMLElement;
  label: string;
  setFile: (filePath: string | null) => void;
  setMode: (mode: "inline" | "external", legacy?: boolean) => void;
}

function basename(filePath: string): string {
  return filePath.split(/[/\\]/).pop() ?? filePath;
}

export function createDiagramCardHeader(
  opts: DiagramCardHeaderOptions,
): DiagramCardHeaderHandle {
  const format =
    diagramFormatById(opts.formatId) ??
    diagramFormatByFenceOrAlias(opts.formatId) ??
    diagramFormatByLinkedFormat(opts.formatId);
  const meta = format ? diagramCardMetadata(format.id) : undefined;
  const label = meta?.label ?? format?.label ?? opts.formatId;
  const fence = opts.fence ?? format?.fence ?? opts.formatId;

  const header = document.createElement("div");
  header.className = "drawing-block-header";
  const title = document.createElement("div");
  title.className = "drawing-block-title";

  const formatLabel = document.createElement("span");
  formatLabel.className = "linked-content-format-label";
  formatLabel.textContent = label;

  const separator = document.createElement("span");
  separator.className = "linked-content-title-sep";

  const modeChip = document.createElement("span");
  modeChip.className = "linked-content-mode-chip";

  const fileChip = document.createElement("span");
  fileChip.className = "linked-content-file-chip";

  title.append(formatLabel, separator, modeChip, fileChip);
  header.appendChild(title);

  let moveButton: HTMLButtonElement | null = null;
  if (opts.onMoveToFile) {
    moveButton = createButton({
      label: "Move to file",
      variant: "secondary",
      size: "sm",
      iconStart: "new-file",
      extraClass: "linked-content-move-button",
      onClick: (event) => {
        event.stopPropagation();
        opts.onMoveToFile?.();
      },
    });
    moveButton.dataset.action = "move-to-file";
    header.appendChild(moveButton);
  }

  const setFile = (filePath: string | null) => {
    const show = Boolean(filePath);
    fileChip.hidden = !show;
    if (show && filePath) {
      fileChip.textContent = basename(filePath);
      fileChip.title = filePath;
    } else {
      fileChip.textContent = "";
      fileChip.removeAttribute("title");
    }
  };

  const setMode = (mode: "inline" | "external", legacy = false) => {
    const inline = mode === "inline";
    separator.textContent = inline ? "\u00b7" : "/";
    separator.hidden = false;
    modeChip.hidden = !inline;
    modeChip.textContent = legacy ? "Inline (legacy)" : "Inline";
    modeChip.title = inline
      ? legacy
        ? `Legacy inline fence: ${fence}`
        : `Inline fence: ${fence}`
      : "";
    if (moveButton) moveButton.hidden = !(inline && legacy);
    if (!inline) setFile(opts.filePath ?? null);
    header.setAttribute(
      "aria-label",
      inline
        ? `${label} \u00b7 ${legacy ? "Inline (legacy)" : "Inline"}`
        : `${label} / ${opts.filePath ? basename(opts.filePath) : "External"}`,
    );
  };

  setMode(opts.mode, opts.legacy === true);
  setFile(opts.mode === "external" ? (opts.filePath ?? null) : null);

  return { header, label, setFile, setMode };
}
