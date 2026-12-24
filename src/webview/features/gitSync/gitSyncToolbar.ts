/**
 * "Save to Git" toolbar button — commits, syncs, and pushes the currently
 * open file. See docs/superpowers/specs/2026-08-16-save-to-git-design.md.
 */

import { registerEditorCommand } from "../../core/editorCommands";
import { getVscodeApi } from "../../utils/vscodeApi";
import { triggerGitSyncFlow } from "./gitSyncFlow";

registerEditorCommand({
  id: "export.git",
  run: () => {
    const vscode = getVscodeApi();
    if (vscode) {
      triggerGitSyncFlow({ vscode });
    }
  },
});
