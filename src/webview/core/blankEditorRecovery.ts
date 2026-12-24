/**
 * blankEditorRecovery.ts — decides when a visible-but-blank editor should ask
 * the host for another document sync. The decision is DOM-free (clock
 * injected); installBlankEditorRecovery wires it to window events.
 *
 * Tab switches fire focus/visibility events constantly. A tab whose first
 * UPDATE is still loading or parsing looks blank, and re-requesting it only
 * queues more large parses in the shared renderer. So:
 * - the initial READY counts as the first request in flight;
 * - at most one request in flight, until an UPDATE arrives or a cooldown
 *   passes (so a tab whose first UPDATE was lost still recovers);
 * - never while a received first UPDATE is waiting to be parsed.
 */

export const BLANK_RECOVERY_COOLDOWN_MS = 5000;

export interface BlankRecoveryInput {
  visible: boolean;
  /** The editor has been created, i.e. the first UPDATE was applied. */
  editorCreated: boolean;
  domBlank: boolean;
}

export interface BlankEditorRecovery {
  shouldResync(input: BlankRecoveryInput): boolean;
  /** Call right after sending a recovery READY. */
  noteRequested(): void;
  /** Call whenever the host's UPDATE arrives. */
  noteUpdateReceived(): void;
}

export function createBlankEditorRecovery(deps: {
  now: () => number;
  cooldownMs?: number;
}): BlankEditorRecovery {
  const cooldownMs = deps.cooldownMs ?? BLANK_RECOVERY_COOLDOWN_MS;
  // The page's initial READY is the first request in flight.
  let requestedAt: number | null = deps.now();
  let updateSeen = false;
  return {
    shouldResync({ visible, editorCreated, domBlank }) {
      if (!visible || !domBlank) return false;
      if (!editorCreated && updateSeen) return false;
      return requestedAt === null || deps.now() - requestedAt >= cooldownMs;
    },
    noteRequested() {
      requestedAt = deps.now();
    },
    noteUpdateReceived() {
      updateSeen = true;
      requestedAt = null;
    },
  };
}

/**
 * Checks 120 ms after focus/pageshow/visible whether the editor is blank and,
 * if the policy allows, asks the host to resync. Returns the policy so the
 * UPDATE handler can call noteUpdateReceived().
 */
export function installBlankEditorRecovery(deps: {
  editorCreated: () => boolean;
  isDomBlank: () => boolean;
  requestResync: (reason: string) => void;
}): BlankEditorRecovery {
  const policy = createBlankEditorRecovery({ now: () => Date.now() });
  const schedule = (trigger: string) =>
    window.setTimeout(() => {
      const input = {
        visible: document.visibilityState === "visible",
        editorCreated: deps.editorCreated(),
        domBlank: deps.isDomBlank(),
      };
      if (!policy.shouldResync(input)) return;
      policy.noteRequested();
      deps.requestResync(`blank-editor-${trigger}`);
    }, 120);
  window.addEventListener("focus", () => schedule("focus"));
  window.addEventListener("pageshow", () => schedule("pageshow"));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") schedule("visible");
  });
  return policy;
}
