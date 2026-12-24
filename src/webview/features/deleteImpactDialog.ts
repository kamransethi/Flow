/**
 * deleteImpactDialog.ts — Dialog for showing files affected by a deletion.
 *
 * When a file is deleted or moved, this dialog shows all markdown files
 * that link to it, allowing the user to open them all at once to fix the links.
 */

import { DialogSystem } from "../core/dialogSystem";
import { onHostMessage } from "../core/hostMessageRouter";
import { MessageType } from "../../shared/messageTypes";

export interface DeleteImpactEntry {
  sourcePath: string;
  lineNumber: number;
  context: string;
}

/**
 * Open a dialog showing all files affected by a deletion or move.
 * Lists every affected file with line number and context, and provides
 * an "Open all in tabs" button to view all affected files at once.
 *
 * @param deletedPath  The path of the file that was deleted or moved
 * @param affected     Array of files that reference the deleted path
 * @param onOpenAllInTabs  Callback invoked with all affected paths when
 *                         the user clicks "Open all in tabs"
 */
export function openDeleteImpactDialog(
  deletedPath: string,
  affected: DeleteImpactEntry[],
  onOpenAllInTabs: (paths: string[]) => void,
): void {
  const content = document.createElement("div");

  const intro = document.createElement("p");
  intro.className = "ui-dialog-message";
  intro.textContent = `"${deletedPath}" was deleted. ${affected.length} markdown file${affected.length === 1 ? "" : "s"} link to it, and these links are now broken:`;
  content.appendChild(intro);

  const list = document.createElement("ul");
  list.className = "dialog-list";
  for (const entry of affected) {
    const item = document.createElement("li");
    item.setAttribute("data-affected-path", entry.sourcePath);
    item.textContent = `${entry.sourcePath}:${entry.lineNumber} — ${entry.context}`;
    list.appendChild(item);
  }
  content.appendChild(list);

  void DialogSystem.openForm({
    title: "Fix links to deleted file",
    body: content,
    primary: "Open all in tabs",
    cancel: "Dismiss",
    onSubmit: () => onOpenAllInTabs(affected.map((a) => a.sourcePath)),
  });
}

// Host message (ADR 0002): the host detected a deletion that breaks links.
onHostMessage(
  MessageType.OPEN_DELETE_IMPACT_DIALOG,
  ({ deletedPath, affected }, ctx) =>
    openDeleteImpactDialog(deletedPath, affected, (paths) => {
      ctx.vscode.postMessage({ type: MessageType.OPEN_FILES_IN_TABS, paths });
    }),
);
