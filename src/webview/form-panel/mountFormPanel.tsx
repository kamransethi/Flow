/**
 * Mounts the Form adapter into the generic modeler root (spec 198 Phase C).
 * Imported lazily by index.tsx only when FLOW_FORM_INIT is set.
 */
import { mountModelerRoot, type ModelerPanelMode } from "../core/modelerPanel";
import { FormApp } from "./FormApp";

export interface FormPanelInit {
  content: string;
  requestId: string;
  theme: string;
  /** "file" for the .form custom editor, "block" when opened from a note. */
  mode?: ModelerPanelMode;
}

export function mountFormPanel(init: FormPanelInit): void {
  mountModelerRoot(init, (post) => (
    <FormApp
      content={init.content}
      requestId={init.requestId}
      mode={init.mode ?? "block"}
      post={post}
    />
  ));
}
