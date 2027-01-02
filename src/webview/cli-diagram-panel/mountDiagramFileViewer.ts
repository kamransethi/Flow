/**
 * Compatibility module for the former preview-first diagram file editor shell.
 * The shared text-diagram workbench now handles preview, source, problems,
 * header actions and Edit in IDE; see
 * `src/webview/text-diagram-workbench/mountTextDiagramWorkbench.ts`.
 */
import {
  mountTextDiagramWorkbench,
  type TextDiagramWorkbenchHandle,
} from "../text-diagram-workbench/mountTextDiagramWorkbench";

export interface DiagramFileViewerInit {
  formatId: string;
  label: string;
  fileName: string;
  text: string;
  revision?: string;
  title?: string;
  mode?: "inline" | "file";
}

export function mountDiagramFileViewer(
  root: HTMLElement,
  init: DiagramFileViewerInit,
): TextDiagramWorkbenchHandle {
  return mountTextDiagramWorkbench(root, {
    title: init.title ?? init.label,
    fileName: init.fileName,
    formatId: init.formatId,
    label: init.label,
    mode: init.mode ?? "file",
    source: init.text,
    ...(init.revision ? { revision: init.revision } : {}),
  });
}
