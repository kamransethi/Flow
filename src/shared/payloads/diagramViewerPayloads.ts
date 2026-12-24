/**
 * Diagram viewer tab messages (spec 170, widened in spec 215): a diagram card
 * sends its rendered SVG (and, for inline source diagrams, the source) so the
 * host opens it in a pan/zoom/scroll tab beside the note. Edits from the
 * viewer's source pane go back to the owning editor webview for Apply to note.
 */

export const DIAGRAM_VIEWER_MESSAGE_TYPES = {
  OPEN_DIAGRAM_VIEWER: "openDiagramViewer",
  DIAGRAM_VIEWER_APPLY: "diagramViewerApply",
  DIAGRAM_VIEWER_APPLY_RESULT: "diagramViewerApplyResult",
} as const;

/** Diagram formats that open in the diagram viewer tab. */
export type DiagramViewerKind =
  "mermaid" | "ofk" | "d2" | "dot" | "bpmn" | "dmn";

export type DiagramViewerWebviewToHostPayloads = {
  /** Show a diagram drawing in its own viewer tab. */
  [DIAGRAM_VIEWER_MESSAGE_TYPES.OPEN_DIAGRAM_VIEWER]: {
    kind: DiagramViewerKind;
    /** 1-based position of the block among blocks of its kind. */
    index: number;
    svg: string;
    /** Inline fence source for the viewer's Edit source pane. */
    source?: string;
    /** Linked file path relative to the note, when the drawing is a file. */
    filePath?: string;
    /** Toolbar label for opening the linked file's editor. */
    editorLabel?: string;
  };
  /** Viewer source pane → host: write this source back into the note. */
  [DIAGRAM_VIEWER_MESSAGE_TYPES.DIAGRAM_VIEWER_APPLY]: {
    kind: DiagramViewerKind;
    index: number;
    source: string;
    /** Source the viewer opened with; refuses to overwrite a changed block. */
    expectedSource?: string;
  };
  /** Owning editor webview → host: result of applying the viewer's source. */
  [DIAGRAM_VIEWER_MESSAGE_TYPES.DIAGRAM_VIEWER_APPLY_RESULT]: {
    kind: DiagramViewerKind;
    index: number;
    ok: boolean;
  };
};

export type DiagramViewerHostToWebviewPayloads = {
  /** Host → owning editor webview: apply the viewer's edited source. */
  [DIAGRAM_VIEWER_MESSAGE_TYPES.DIAGRAM_VIEWER_APPLY]: {
    kind: DiagramViewerKind;
    index: number;
    source: string;
    expectedSource?: string;
  };
  /** Host → viewer: whether the note accepted the edited source. */
  [DIAGRAM_VIEWER_MESSAGE_TYPES.DIAGRAM_VIEWER_APPLY_RESULT]: {
    kind: DiagramViewerKind;
    index: number;
    ok: boolean;
  };
};
