/**
 * "Save as SVG…" / "Save as CSV…" for the embed card's Export menu. The
 * webview cannot write files, so the entry posts EXPORT_EMBED_FILE and the
 * host (editor/handlers/embedExportHandler.ts) shows the save dialog.
 */

import {
  MessageType,
  postTypedMessage,
  type EmbedExportFormat,
} from "../../shared/messageTypes";
import type { EmbedCardAction } from "./uiDomEmbedCard";

const LABELS: Record<EmbedExportFormat, string> = {
  svg: "Save as SVG…",
  png: "Save as PNG…",
  csv: "Save as CSV…",
  form: "Save as .form…",
};

/** File name stem for an export: the linked file's name, else a fallback. */
export function embedExportName(
  filePath: string | null | undefined,
  fallback: string,
): string {
  const base = filePath?.split(/[/\\]/).pop() ?? "";
  return base.replace(/\.[^.]+$/, "") || fallback;
}

export function saveEmbedFileAction(o: {
  format: EmbedExportFormat;
  /** The data to save; null disables the entry. */
  data: string | null;
  /** File name stem; the extension is added. */
  name: string;
  disabledReason?: string;
}): EmbedCardAction {
  return {
    id: `save-${o.format}`,
    label: LABELS[o.format],
    icon: "save-as",
    disabled: !o.data,
    disabledReason: o.disabledReason ?? "There is nothing to save yet",
    onSelect: () => {
      if (!o.data) return;
      postTypedMessage(MessageType.EXPORT_EMBED_FILE, {
        format: o.format,
        suggestedName: `${o.name}.${o.format}`,
        data: o.data,
      });
    },
  };
}
