/**
 * Flow toolbar for the DMN panel: undo/redo, DMN view tabs and search.
 * Zoom and Fit live in the shared PanelShell slots.
 */
import { useEffect, useState } from "react";
import { IconButton } from "../components/IconButton";
import { modelerDisabledReason } from "../core/modelerPanel";
import { formatShortcut } from "../utils/platform";
import type { DmnModelerLike } from "./dmnModeler";
import {
  EMPTY_DMN_TOOLBAR_STATE,
  actionOpenView,
  actionRedo,
  actionSearch,
  actionUndo,
  dmnViewLabel,
  readDmnToolbarState,
  type DmnToolbarState,
} from "./dmnEditorControls";

const EVENTS = [
  "commandStack.changed",
  "views.changed",
  "canvas.viewbox.changed",
  "import.done",
];

interface Props {
  modeler: DmnModelerLike | null;
  revision: number;
  onToolbarState?: (state: DmnToolbarState) => void;
}

export function DmnToolbar({ modeler, revision, onToolbarState }: Props) {
  const [toolbar, setToolbar] = useState<DmnToolbarState>(
    EMPTY_DMN_TOOLBAR_STATE,
  );

  useEffect(() => {
    onToolbarState?.(toolbar);
  }, [toolbar, onToolbarState]);

  useEffect(() => {
    if (!modeler) {
      setToolbar(EMPTY_DMN_TOOLBAR_STATE);
      return;
    }
    const refresh = (): void => setToolbar(readDmnToolbarState(modeler));
    refresh();
    for (const event of EVENTS) modeler.on(event, refresh);
    return () => {
      for (const event of EVENTS) modeler.off?.(event, refresh);
    };
  }, [modeler, revision]);

  const disabledReason = (reason: string): string =>
    modelerDisabledReason(toolbar.ready, reason);
  const searchReason = modelerDisabledReason(
    toolbar.ready,
    toolbar.hasDiagram
      ? "Nothing to search yet"
      : "Search is available in the diagram view",
  );

  return (
    <div className="dmn-toolbar" role="toolbar" aria-label="DMN editor">
      <div className="dmn-toolbar-group" role="group" aria-label="History">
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

      <div
        className="dmn-toolbar-group dmn-view-tabs"
        role="tablist"
        aria-label="DMN view"
      >
        {toolbar.views.map((view) => (
          <button
            key={view.id}
            type="button"
            role="tab"
            className="dmn-view-tab"
            aria-selected={toolbar.activeViewId === view.id}
            onClick={() => modeler && actionOpenView(modeler, view.id)}
          >
            {dmnViewLabel(view, toolbar.views)}
          </button>
        ))}
      </div>

      <span className="dmn-toolbar-spacer" />
      <div className="dmn-toolbar-group" role="group" aria-label="Find">
        <IconButton
          size="sm"
          icon="search"
          label={`Search diagram (${formatShortcut({ mod: true, key: "F" })})`}
          disabled={!toolbar.hasDiagram}
          disabledReason={searchReason}
          onClick={() => modeler && actionSearch(modeler)}
        />
      </div>
    </div>
  );
}
