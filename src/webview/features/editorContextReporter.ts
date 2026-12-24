/**
 * Tells the host where the user is in the note (spec 140, ADR 0016), so
 * `flow_get_editor_context` can answer for a Flow custom editor, which has no
 * `activeTextEditor`. Reports the selection, heading path and cursor line
 * after the selection settles; the host throttles and writes the state file,
 * and removes it when the editor goes away.
 */

import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import { collectEditorContext } from "../core/editorContext";
import { registerEditorFeature } from "../core/featureRegistry";
import { debounce } from "../utils/debounce";

/** Wait this long after the last selection change before reporting. */
export const EDITOR_CONTEXT_DEBOUNCE_MS = 250;

registerEditorFeature("editorContextReporter", {
  onInit(editor) {
    const report = (): void => {
      if (editor.isDestroyed) return;
      const c = collectEditorContext(editor);
      postTypedMessage(MessageType.EDITOR_CONTEXT_CHANGED, {
        headingPath: c.headingPath,
        cursorLine: c.cursorLine,
        ...(c.selection ? { selection: c.selection } : {}),
        ...(c.block ? { block: c.block } : {}),
      });
    };
    const debounced = debounce(report, EDITOR_CONTEXT_DEBOUNCE_MS);
    const clear = (): void => {
      postTypedMessage(MessageType.EDITOR_CONTEXT_CLEARED, {});
    };
    editor.on("selectionUpdate", debounced);
    editor.on("focus", debounced);
    window.addEventListener("pagehide", clear);
    debounced();
    return () => {
      editor.off("selectionUpdate", debounced);
      editor.off("focus", debounced);
      window.removeEventListener("pagehide", clear);
      debounced.cancel();
      clear();
    };
  },
});
