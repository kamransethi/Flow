/**
 * Shared save/cancel dispatcher for standalone diagram-editor `WebviewPanel`s
 * (BPMN, Gantt, Excalidraw, Spreadsheet).
 *
 * Spec 105 (webview-architecture-consolidation): these panels each used to
 * hand-roll their own `if (msg.command === "save")` check against an untyped
 * `{command: "save"|"cancel"}` protocol. This helper centralizes that dispatch
 * against typed `MessageType` entries instead, so a typo/rename on either side
 * (webview panel app vs. extension-host handler) is caught by the type system
 * rather than failing silently at runtime.
 *
 * This is intentionally lighter than the `router`/`HostPlugin` pattern in
 * `src/editor/handlers/index.ts` — that pattern is designed for the many
 * message types flowing through the single, long-lived main editor webview.
 * Each diagram panel here is a short-lived, per-invocation `WebviewPanel` with
 * only 2-3 message types, so a small dedicated dispatcher avoids forcing that
 * heavier abstraction onto a 2-message use case.
 */

export interface PanelSaveCancelMessage {
  type: string;
  [key: string]: unknown;
}

export interface PanelDispatcherOptions<TSave extends PanelSaveCancelMessage> {
  /** The MessageType value that signals "save". */
  saveType: string;
  /** The MessageType value that signals "cancel", if this panel supports cancel. */
  cancelType?: string;
  /** Called when a save message is received, with the full typed message. */
  onSave: (message: TSave) => void | Promise<void>;
  /** Called when a cancel message is received. */
  onCancel?: () => void;
  /** Shared chrome messages (status request, theme, host commands); true = handled. */
  onMessage?: (message: PanelSaveCancelMessage) => boolean;
}

/** Message handler that dispatches typed save/cancel messages. */
export function panelSaveCancelHandler<
  TSave extends PanelSaveCancelMessage = PanelSaveCancelMessage,
>(
  options: PanelDispatcherOptions<TSave>,
): (msg: { type?: string; [key: string]: unknown }) => void | Promise<void> {
  const { saveType, cancelType, onSave, onCancel, onMessage } = options;
  return async (msg: { type?: string; [key: string]: unknown }) => {
    if (!msg || typeof msg.type !== "string") return;
    const message = msg as PanelSaveCancelMessage;
    if (onMessage && onMessage(message)) return;
    if (message.type === saveType) {
      await onSave(message as TSave);
      return;
    }
    if (cancelType && message.type === cancelType) {
      onCancel?.();
    }
  };
}
