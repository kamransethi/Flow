/**
 * Messages from the OpenFlowKit canvas webview (spec 174). The canvas panel is
 * a custom editor, so it dispatches straight to this function (not through the
 * main editor's MessageRouter); the provider supplies the sink.
 */
import { MessageType } from "../../shared/messageTypes";
import type { OfkCanvasBridgeResult } from "../../shared/payloads/ofkCanvasPayloads";

export interface OpenflowCanvasSink {
  /** The canvas is ready for OFK_CANVAS_LOAD. */
  ready(): void;
  /** The canvas's canonical document text changed. */
  changed(text: string): void;
  /** The canvas answered an agent bridge request. */
  agentResult(result: OfkCanvasBridgeResult): void;
  /** The canvas announced the open document. */
  agentHello(document: unknown): void;
  /** Flow's top bar asked to apply a fence canvas back to its note. */
  applyToNote?(): void;
  /** Flow's top bar asked to save the file. */
  save?(): void;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

function isBridgeResult(value: unknown): value is OfkCanvasBridgeResult {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.ok === "boolean" &&
    (value.error === undefined || typeof value.error === "string")
  );
}

/** Routes one webview message to the sink. Returns true when it was ours. */
export function handleOpenflowCanvasMessage(
  msg: unknown,
  sink: OpenflowCanvasSink,
): boolean {
  if (!isRecord(msg)) return false;
  switch (msg.type) {
    case MessageType.OFK_CANVAS_READY:
      sink.ready();
      return true;
    case MessageType.OFK_CANVAS_CHANGED:
      if (typeof msg.text === "string") sink.changed(msg.text);
      return true;
    case MessageType.OFK_CANVAS_AGENT_RESULT:
      if (isBridgeResult(msg.result)) sink.agentResult(msg.result);
      return true;
    case MessageType.OFK_CANVAS_AGENT_HELLO:
      sink.agentHello(msg.document);
      return true;
    case MessageType.OFK_CANVAS_APPLY_TO_NOTE:
      sink.applyToNote?.();
      return true;
    case MessageType.OFK_CANVAS_SAVE:
      sink.save?.();
      return true;
    default:
      return false;
  }
}
