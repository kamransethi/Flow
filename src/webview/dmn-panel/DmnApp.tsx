/**
 * DMN editor panel adapter (spec 198). The engine-generic panel core lives in
 * `src/webview/core/modelerPanel.ts`; this file supplies the dmn-js modeler,
 * toolbar and shared zoom header controls.
 */
import { IconButton } from "../components/IconButton";
import { ModelerPanel } from "../components/ModelerPanel";
import {
  modelerDisabledReason,
  type ModelerPanelMode,
} from "../core/modelerPanel";
import { ZOOM_LABELS } from "../core/panelZoom";
import { DIAGRAM_FORMATS } from "../../shared/diagramRegistry.generated";
import {
  EMPTY_DMN_TOOLBAR_STATE,
  actionFit,
  actionZoomReset,
  actionZoomStep,
  type DmnToolbarState,
} from "./dmnEditorControls";
import {
  createDmnModeler,
  type CreateDmnModeler,
  type DmnModelerLike,
} from "./dmnModeler";
import { DmnToolbar } from "./DmnToolbar";

export type DmnPanelMode = ModelerPanelMode;

const DMN_FORMAT = DIAGRAM_FORMATS.find((format) => format.id === "dmn");
const DMN_MODELER =
  DMN_FORMAT && "modeler" in DMN_FORMAT ? DMN_FORMAT.modeler : undefined;

const DMN_MESSAGES = {
  createFailed: "The DMN editor could not start",
  openBlockHint: "Cancel, then fix the DMN source in the note.",
  openFileHint:
    "Fix the XML in a text editor (Reopen Editor With… Text Editor).",
};

interface Props {
  content: string;
  requestId: string;
  mode: DmnPanelMode;
  post: (message: unknown) => void;
  /** Injected in tests; defaults to the dmn-js Modeler. */
  createModeler?: CreateDmnModeler;
}

export function DmnApp({
  content,
  requestId,
  mode,
  post,
  createModeler = createDmnModeler,
}: Props) {
  return (
    <ModelerPanel<DmnModelerLike, DmnToolbarState>
      format="dmn"
      content={content}
      requestId={requestId}
      mode={mode}
      post={post}
      createModeler={createModeler}
      titleLabel={DMN_MODELER?.titleLabel ?? "DMN decision"}
      mark="graph"
      emptyToolbarState={EMPTY_DMN_TOOLBAR_STATE}
      messages={DMN_MESSAGES}
      header={({ modeler, toolbarState }) => {
        const zoomReason = modelerDisabledReason(
          toolbarState.ready,
          "Zoom is available in the diagram view",
        );
        const fitReason = modelerDisabledReason(
          toolbarState.ready,
          "Fit is available in the diagram view",
        );
        return {
          items: [
            {
              id: "zoom.out",
              slot: "zoom" as const,
              tier: "essential" as const,
              unit: "zoom",
              rank: 20,
              menuGroup: "Zoom",
              label: ZOOM_LABELS.zoomOut,
              icon: "zoom-out",
              compact: "hide" as const,
              content: (
                <IconButton
                  size="sm"
                  icon="zoom-out"
                  label={ZOOM_LABELS.zoomOut}
                  disabled={!toolbarState.hasDiagram}
                  disabledReason={zoomReason}
                  onClick={() => modeler && actionZoomStep(modeler, -1)}
                />
              ),
            },
            {
              id: "zoom.readout",
              slot: "zoom" as const,
              tier: "essential" as const,
              unit: "zoom",
              rank: 20,
              menuGroup: "Zoom",
              label: "Reset zoom to 100%",
              compact: "min" as const,
              content: (
                <button
                  type="button"
                  className="dmn-toolbar-zoom"
                  aria-label={`Reset zoom to 100%, current ${toolbarState.zoomPercent}%`}
                  title={ZOOM_LABELS.reset}
                  disabled={!toolbarState.hasDiagram}
                  onClick={() => modeler && actionZoomReset(modeler)}
                >
                  {toolbarState.zoomPercent}%
                </button>
              ),
            },
            {
              id: "zoom.in",
              slot: "zoom" as const,
              tier: "essential" as const,
              unit: "zoom",
              rank: 20,
              menuGroup: "Zoom",
              label: ZOOM_LABELS.zoomIn,
              icon: "zoom-in",
              compact: "hide" as const,
              content: (
                <IconButton
                  size="sm"
                  icon="zoom-in"
                  label={ZOOM_LABELS.zoomIn}
                  disabled={!toolbarState.hasDiagram}
                  disabledReason={zoomReason}
                  onClick={() => modeler && actionZoomStep(modeler, 1)}
                />
              ),
            },
            {
              id: "fit",
              slot: "fit" as const,
              tier: "standard" as const,
              rank: 25,
              menuGroup: "Zoom",
              label: ZOOM_LABELS.fit,
              icon: "fit",
              content: (
                <IconButton
                  size="sm"
                  icon="fit"
                  label={ZOOM_LABELS.fit}
                  disabled={!toolbarState.hasDiagram}
                  disabledReason={fitReason}
                  onClick={() => modeler && actionFit(modeler)}
                />
              ),
            },
          ],
        };
      }}
      toolbar={({ modeler, revision, onToolbarState }) => (
        <DmnToolbar
          modeler={modeler}
          revision={revision}
          onToolbarState={onToolbarState}
        />
      )}
    />
  );
}
