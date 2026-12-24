/**
 * Mounts the BPMN adapter into the generic modeler root (spec 196). Imported
 * lazily by index.tsx only when FLOW_BPMN_INIT is set, so library mode in the
 * main editor webview never acquires the VS Code API at module load.
 */
import { mountModelerRoot, type ModelerPanelMode } from "../core/modelerPanel";
import { BpmnApp } from "./BpmnApp";

export interface BpmnPanelInit {
  content: string;
  requestId: string;
  theme: string;
  /** "file" for the .bpmn custom editor, "block" when opened from a note. */
  mode?: ModelerPanelMode;
}

export function mountBpmnPanel(init: BpmnPanelInit): void {
  mountModelerRoot(init, (post) => (
    <BpmnApp
      content={init.content}
      requestId={init.requestId}
      mode={init.mode ?? "block"}
      post={post}
    />
  ));
}
