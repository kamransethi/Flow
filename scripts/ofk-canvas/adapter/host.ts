// Host transport and the single document the canvas edits. Runs inside the webview only.
import { parseAgentDocument } from "@/agent";
import { createEmptyV2Document } from "@/opencanvas/presentation/v2/v2Document";
import { canonicalText, interpretText } from "./documentText";
import {
  parseHostMessage,
  type CanvasToHost,
  type HostToCanvas,
} from "./protocol";

interface VsCodeApi {
  postMessage: (message: unknown) => void;
}
declare global {
  interface Window {
    acquireVsCodeApi?: () => VsCodeApi;
  }
}

let api: VsCodeApi | null = null;
export function postToHost(message: CanvasToHost): void {
  api ??=
    typeof window.acquireVsCodeApi === "function"
      ? window.acquireVsCodeApi()
      : { postMessage: (m) => window.parent.postMessage(m, "*") };
  api.postMessage(message);
}

type SceneDocument = ReturnType<typeof parseAgentDocument>;
export interface HostState {
  document: SceneDocument;
  revision: number;
  savedAt: string;
}

let state: HostState | null = null;
let lastText = "";

export const hostState = (): HostState | null => state;

function open(text: string, revision: number): HostState {
  const outcome = interpretText(text);
  let document: SceneDocument;
  if (outcome.kind === "empty") document = createEmptyV2Document("ofk-canvas");
  else if (outcome.kind === "json")
    document = parseAgentDocument(outcome.value);
  else throw new Error(`Not a valid OpenFlowKit document: ${outcome.message}`);
  lastText = text.trim() === "" ? "" : text;
  return { document, revision, savedAt: new Date().toISOString() };
}

/** Called by the repository on every save; posts the canonical text when it differs from what the host has. */
export function commit(document: SceneDocument, revision: number): HostState {
  state = { document, revision, savedAt: new Date().toISOString() };
  const text = canonicalText(document);
  if (text !== lastText) {
    lastText = text;
    postToHost({ type: "OFK_CANVAS_CHANGED", text });
  }
  return state;
}

export type HostListener = (
  message: HostToCanvas,
  state: HostState | null,
) => void;
const listeners = new Set<HostListener>();
export function onHostMessage(listener: HostListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

let started = false;
/** Starts listening and tells the host the canvas is ready. */
export function startHost(onError: (message: string) => void): void {
  if (started) return;
  started = true;
  window.addEventListener("message", (event: MessageEvent) => {
    const message = parseHostMessage(event.data);
    if (!message) return;
    try {
      if (message.type === "OFK_CANVAS_LOAD") state = open(message.text, 1);
      else if (message.type === "OFK_CANVAS_REPLACE")
        state = open(message.text, (state?.revision ?? 0) + 1);
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
      return;
    }
    listeners.forEach((listener) => listener(message, state));
  });
  postToHost({ type: "OFK_CANVAS_READY" });
}
