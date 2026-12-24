/**
 * Per-document edit queue shared by `DocumentSync` (webview edits/saves) and
 * the Link Integrity Pipeline (in-memory fixes) so a save and an in-flight fix
 * for the same document serialize instead of overwriting each other (spec 202
 * FR-007).
 */

import { logError } from "./logger";

const queues = new Map<string, Promise<unknown>>();

/**
 * Run `editFn` after every previously queued edit for `docUri` has settled.
 * Errors are logged to the Flow channel and resolve `undefined`.
 */
export function enqueueDocumentEdit<T>(
  docUri: string,
  editFn: () => Promise<T>,
): Promise<T | undefined> {
  const run = async (): Promise<T | undefined> => {
    try {
      return await editFn();
    } catch (err) {
      logError("documentSync", `Error in enqueued edit: ${err}`, {
        toast: false,
      });
      return undefined;
    }
  };
  const previous = queues.get(docUri) ?? Promise.resolve();
  const next = previous.then(run);
  queues.set(docUri, next);
  void next.then(() => {
    if (queues.get(docUri) === next) queues.delete(docUri);
  });
  return next;
}
