/**
 * Form panel adapter (spec 198 Phase C). The engine-generic panel core lives
 * in `src/webview/core/modelerPanel.ts`; this file supplies the form-js
 * FormEditor, toolbar and shared zoom header controls.
 */
import { useState } from "react";
import { IconButton } from "../components/IconButton";
import { ModelerPanel } from "../components/ModelerPanel";
import {
  modelerDisabledReason,
  type ModelerPanelMode,
} from "../core/modelerPanel";
import { ZOOM_LABELS } from "../core/panelZoom";
import type { ModelerLike } from "../core/modelerPanelSync";
import { DIAGRAM_FORMATS } from "../../shared/diagramRegistry.generated";
import {
  EMPTY_FORM_TOOLBAR_STATE,
  actionZoomStep,
  applyFormZoom,
  type FormToolbarState,
} from "./formEditorControls";
import {
  createFormModeler,
  type CreateFormModeler,
  type FormModelerLike,
} from "./formModeler";
import { FormToolbar } from "./FormToolbar";

export type FormPanelMode = ModelerPanelMode;

const FORM_FORMAT = DIAGRAM_FORMATS.find((format) => format.id === "form");
const FORM_MODELER =
  FORM_FORMAT && "modeler" in FORM_FORMAT ? FORM_FORMAT.modeler : undefined;

const FORM_MESSAGES = {
  createFailed: "The form editor could not start",
  openBlockHint: "Cancel, then fix the form schema in the note.",
  openFileHint:
    "Fix the JSON schema in a text editor (Reopen Editor With… Text Editor).",
};

interface Props {
  content: string;
  requestId: string;
  mode: FormPanelMode;
  post: (message: unknown) => void;
  /** Injected in tests; defaults to the form-js FormEditor. */
  createModeler?: CreateFormModeler;
}

export function FormApp({
  content,
  requestId,
  mode,
  post,
  createModeler = createFormModeler,
}: Props) {
  const [zoomPercent, setZoomPercent] = useState(100);

  const zoomTo = (percent: number): void => {
    setZoomPercent(applyFormZoom(percent));
  };

  return (
    <ModelerPanel<FormModelerLike, FormToolbarState>
      format="form"
      content={content}
      requestId={requestId}
      mode={mode}
      post={post}
      createModeler={createModeler}
      titleLabel={FORM_MODELER?.titleLabel ?? "Form"}
      mark="symbol-structure"
      emptyToolbarState={EMPTY_FORM_TOOLBAR_STATE}
      messages={FORM_MESSAGES}
      header={({
        modeler,
        toolbarState,
      }: {
        modeler: ModelerLike | null;
        toolbarState: FormToolbarState;
      }) => {
        const zoomReason = modelerDisabledReason(
          toolbarState.ready,
          "Zoom is available in the form designer",
        );
        const fitReason = modelerDisabledReason(
          toolbarState.ready,
          "Fit is available in the form designer",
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
                  disabled={!modeler || !toolbarState.ready}
                  disabledReason={zoomReason}
                  onClick={() => zoomTo(actionZoomStep(zoomPercent, -1))}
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
                  className="form-toolbar-zoom"
                  aria-label={`Reset zoom to 100%, current ${zoomPercent}%`}
                  title={ZOOM_LABELS.reset}
                  disabled={!modeler || !toolbarState.ready}
                  onClick={() => zoomTo(100)}
                >
                  {zoomPercent}%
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
                  disabled={!modeler || !toolbarState.ready}
                  disabledReason={zoomReason}
                  onClick={() => zoomTo(actionZoomStep(zoomPercent, 1))}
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
                  disabled={!modeler || !toolbarState.ready}
                  disabledReason={fitReason}
                  onClick={() => zoomTo(100)}
                />
              ),
            },
          ],
        };
      }}
      toolbar={({ modeler, revision, onToolbarState }) => (
        <FormToolbar
          modeler={modeler}
          revision={revision}
          onToolbarState={onToolbarState}
        />
      )}
    />
  );
}
