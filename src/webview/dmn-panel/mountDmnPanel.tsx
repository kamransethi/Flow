/**
 * Mounts the DMN adapter into the generic modeler root (spec 198). Imported
 * lazily by index.tsx only when FLOW_DMN_INIT is set, so library mode in the
 * main editor webview never acquires the VS Code API at module load.
 */
import { mountModelerRoot, type ModelerPanelMode } from "../core/modelerPanel";
import { DmnApp } from "./DmnApp";

export interface DmnPanelInit {
  content: string;
  requestId: string;
  theme: string;
  /** "file" for the .dmn custom editor, "block" when opened from a note. */
  mode?: ModelerPanelMode;
}

export function mountDmnPanel(init: DmnPanelInit): void {
  mountModelerRoot(init, (post) => (
    <DmnApp
      content={init.content}
      requestId={init.requestId}
      mode={init.mode ?? "block"}
      post={post}
    />
  ));
}
