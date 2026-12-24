/**
 * Author: Flux Software
 *
 * Feedback for a table action that did not apply to the current selection.
 * The table actions themselves are EditorCommands (core/tableCommands.ts).
 *
 * @module sharedTableOps
 */

import { getVscodeApi } from "./vscodeApi";
import { MessageType } from "../../shared/messageTypes";

/**
 * Default `onActionFailed` feedback: posts the webview's standard
 * host-notification message (see clipboardHandling.ts's `reportPasteOutcome`
 * for the same convention — "the webview has no toast of its own; feedback
 * goes to the host", DESIGN.md §8.6). A refused table action reports through this rather
 * than closing the menu silently.
 */
export function reportTableOpFailed(title: string): void {
  getVscodeApi()?.postMessage({
    type: MessageType.SHOW_INFO,
    message: `"${title}" didn't apply to the current selection.`,
  });
}
