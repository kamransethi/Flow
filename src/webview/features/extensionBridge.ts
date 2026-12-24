/**
 * Extension bridge — subscribes to typed CustomEvents emitted by TipTap extensions
 * and routes them to the VS Code host via postTypedMessage.
 *
 * This is the only place in the webview that translates extension-layer intent
 * into IPC. Extensions remain pure; this feature module owns all IPC dispatch.
 *
 * Pass-through events (payload forwarded unchanged) are declared in
 * extensionEventWiring.ts and auto-wired in a single loop below.
 * Events that transform their payload remain as explicit handlers here.
 */
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import type { WebviewToHostPayloadMap } from "../../shared/messageTypes";
import { onExtensionEvent } from "../core/extensionEventBus";
import { EVENT_WIRING } from "../core/extensionEventWiring";
import { registerEditorFeature } from "../core/featureRegistry";

registerEditorFeature("extensionBridge", {
  onInit(_editor) {
    const unsubs: Array<() => void> = [];

    // ── Auto-wired pass-through events ──────────────────────────────────────
    // Events in EVENT_WIRING pass their payload directly as the message body.
    for (const [eventKey, messageType] of Object.entries(EVENT_WIRING) as Array<
      [keyof typeof EVENT_WIRING, keyof WebviewToHostPayloadMap]
    >) {
      unsubs.push(
        onExtensionEvent(eventKey, (payload) => {
          postTypedMessage(
            messageType,
            payload as WebviewToHostPayloadMap[keyof WebviewToHostPayloadMap],
          );
        }),
      );
    }

    // ── Manual handlers (payload requires transformation) ────────────────────

    // linkedContent:renameFile coerces oldPath null → "" before forwarding.
    unsubs.push(
      onExtensionEvent(
        "linkedContent:renameFile",
        ({ oldPath, newPath, docPath }) => {
          postTypedMessage(MessageType.RENAME_LINKED_FILE, {
            oldPath: oldPath ?? "",
            newPath,
            docPath,
          });
        },
      ),
    );

    return () => unsubs.forEach((unsub) => unsub());
  },
});
