// Host <-> canvas message shapes. Keep names and fields identical to the OFK_CANVAS_* entries in
// src/shared/messageTypes.ts (the canvas bundle cannot import src/, so the shapes are repeated here).

export type OfkTheme = "light" | "dark";

export interface BridgeResultPayload {
  readonly id: string;
  readonly ok: boolean;
  readonly output?: unknown;
  readonly error?: string;
}

export type CanvasToHost =
  | { readonly type: "OFK_CANVAS_READY" }
  | { readonly type: "OFK_CANVAS_CHANGED"; readonly text: string }
  | {
      readonly type: "OFK_CANVAS_AGENT_RESULT";
      readonly result: BridgeResultPayload;
    }
  | { readonly type: "OFK_CANVAS_AGENT_HELLO"; readonly document: unknown };

export type HostToCanvas =
  | {
      readonly type: "OFK_CANVAS_LOAD";
      readonly text: string;
      readonly theme: OfkTheme;
    }
  | { readonly type: "OFK_CANVAS_REPLACE"; readonly text: string }
  | { readonly type: "OFK_CANVAS_AGENT_REQUEST"; readonly request: unknown };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** Narrows a window 'message' payload to a host message; anything else is ignored. */
export function parseHostMessage(data: unknown): HostToCanvas | null {
  if (!isRecord(data)) return null;
  switch (data.type) {
    case "OFK_CANVAS_LOAD":
      return typeof data.text === "string"
        ? {
            type: "OFK_CANVAS_LOAD",
            text: data.text,
            theme: data.theme === "dark" ? "dark" : "light",
          }
        : null;
    case "OFK_CANVAS_REPLACE":
      return typeof data.text === "string"
        ? { type: "OFK_CANVAS_REPLACE", text: data.text }
        : null;
    case "OFK_CANVAS_AGENT_REQUEST":
      return "request" in data
        ? { type: "OFK_CANVAS_AGENT_REQUEST", request: data.request }
        : null;
    default:
      return null;
  }
}
