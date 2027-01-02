/**
 * Compatibility module for the former diagram viewer shell. The shared
 * text-diagram workbench now implements the viewer; see
 * `src/webview/text-diagram-workbench/mountTextDiagramWorkbench.ts`.
 */
import { diagramCardMetadata } from "../../shared/diagramFormats";
import type { DiagramFormatId } from "../../shared/diagramRegistry.generated";
import {
  mountTextDiagramWorkbench,
  type TextDiagramWorkbenchHandle,
} from "../text-diagram-workbench/mountTextDiagramWorkbench";

export interface DiagramViewerInit {
  title: string;
  fileName: string;
  svg: string;
  kind: DiagramFormatId;
  index: number;
  source?: string;
  filePath?: string;
  editorLabel?: string;
  theme?: string;
  view?: string | null;
}

export function mountDiagramViewer(
  root: HTMLElement,
  init: DiagramViewerInit,
): TextDiagramWorkbenchHandle {
  const label = diagramCardMetadata(init.kind)?.label ?? init.kind;
  return mountTextDiagramWorkbench(root, {
    title: init.title,
    fileName: init.fileName,
    formatId: init.kind,
    label,
    mode: "inline",
    source: init.source ?? "",
    svg: init.svg,
    index: init.index,
    ...(init.view !== undefined ? { view: init.view } : {}),
  });
}
