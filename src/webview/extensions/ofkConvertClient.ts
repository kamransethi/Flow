/**
 * Webview side of OFK_CONVERT_MERMAID and OFK_TO_DRAWING (spec 168): sends a
 * request with an id and resolves with the host's reply for that id.
 */

import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import type { OfkConversion } from "../../shared/ofkTypes";

const TIMEOUT_MS = 30_000;

export interface OfkDrawingResult {
  scene: string | null;
  error?: string;
}

type Reply = { requestId?: string } & Record<string, unknown>;

const pending = new Map<string, (reply: Reply) => void>();
let counter = 0;
let listening = false;

function onMessage(event: MessageEvent): void {
  const data = event.data as (Reply & { type?: string }) | null;
  if (
    data?.type !== MessageType.OFK_CONVERTED &&
    data?.type !== MessageType.OFK_DRAWING_SCENE
  )
    return;
  const resolve = data.requestId ? pending.get(data.requestId) : undefined;
  if (!resolve || !data.requestId) return;
  pending.delete(data.requestId);
  resolve(data);
}

function request(send: (requestId: string) => void): Promise<Reply | null> {
  if (!listening) {
    window.addEventListener("message", onMessage);
    listening = true;
  }
  const requestId = `ofk-convert-${Date.now()}-${++counter}`;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (pending.delete(requestId)) resolve(null);
    }, TIMEOUT_MS);
    pending.set(requestId, (reply) => {
      clearTimeout(timer);
      resolve(reply);
    });
    send(requestId);
  });
}

export async function requestMermaidConversion(
  source: string,
): Promise<OfkConversion> {
  const reply = await request((requestId) =>
    postTypedMessage(MessageType.OFK_CONVERT_MERMAID, { requestId, source }),
  );
  return (
    (reply?.conversion as OfkConversion | undefined) ?? {
      ok: false,
      losses: [],
      message: "The conversion did not answer in time",
    }
  );
}

export async function requestOfkDrawing(
  source: string,
  view: string | null,
): Promise<OfkDrawingResult> {
  const reply = await request((requestId) =>
    postTypedMessage(MessageType.OFK_TO_DRAWING, { requestId, source, view }),
  );
  if (!reply) return { scene: null, error: "The conversion timed out" };
  return {
    scene: typeof reply.scene === "string" ? reply.scene : null,
    error: typeof reply.error === "string" ? reply.error : undefined,
  };
}
