/**
 * Flow toolbar for the Form panel: undo/redo with a hint. Zoom and Fit live in
 * the shared PanelShell slots.
 */
import { useEffect, useState } from "react";
import { IconButton } from "../components/IconButton";
import { modelerDisabledReason } from "../core/modelerPanel";
import { formatShortcut } from "../utils/platform";
import type { ModelerLike } from "../core/modelerPanelSync";
import {
  EMPTY_FORM_TOOLBAR_STATE,
  actionRedo,
  actionUndo,
  readFormToolbarState,
  type FormToolbarState,
} from "./formEditorControls";

const EVENTS = [
  "commandStack.changed",
  "selection.changed",
  "import.done",
  "changed",
];

interface Props {
  modeler: ModelerLike | null;
  revision: number;
  onToolbarState?: (state: FormToolbarState) => void;
}

export function FormToolbar({ modeler, revision, onToolbarState }: Props) {
  const [toolbar, setToolbar] = useState<FormToolbarState>(
    EMPTY_FORM_TOOLBAR_STATE,
  );

  useEffect(() => {
    onToolbarState?.(toolbar);
  }, [toolbar, onToolbarState]);

  useEffect(() => {
    if (!modeler) {
      setToolbar(EMPTY_FORM_TOOLBAR_STATE);
      return;
    }
    const refresh = (): void => setToolbar(readFormToolbarState(modeler));
    refresh();
    for (const event of EVENTS) modeler.on(event, refresh);
    return () => {
      for (const event of EVENTS) modeler.off?.(event, refresh);
    };
  }, [modeler, revision]);

  const disabledReason = (reason: string): string =>
    modelerDisabledReason(toolbar.ready, reason);

  return (
    <div className="form-toolbar" role="toolbar" aria-label="Form designer">
      <div className="form-toolbar-group" role="group" aria-label="History">
        <IconButton
          size="sm"
          icon="undo"
          label={`Undo (${formatShortcut({ mod: true, key: "Z" })})`}
          disabled={!toolbar.canUndo}
          disabledReason={disabledReason("Nothing to undo")}
          onClick={() => modeler && actionUndo(modeler)}
        />
        <IconButton
          size="sm"
          icon="redo"
          label={`Redo (${formatShortcut({ mod: true, key: "Y" })})`}
          disabled={!toolbar.canRedo}
          disabledReason={disabledReason("Nothing to redo")}
          onClick={() => modeler && actionRedo(modeler)}
        />
      </div>
      <span className="form-toolbar-spacer" />
      <span className="form-toolbar-hint">
        Drag fields from the palette onto the form.
      </span>
    </div>
  );
}
