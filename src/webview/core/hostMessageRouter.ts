/**
 * hostMessageRouter.ts — registry for host→webview messages.
 *
 * Features and extensions register a handler for the message types they own
 * (`onHostMessage`), so `messageHandler.ts` — webview core — does not have to
 * import every feature to dispatch to it. `setupMessageHandler` keeps the
 * single window `message` listener and hands any type it does not handle
 * itself to `dispatchHostMessage`. See docs/adr/0002.
 *
 * Handlers usually register at module load; the per-message context
 * (editor, VS Code API, frontmatter) is passed at dispatch time, so a
 * handler never needs the editor to exist when it registers.
 */

import type { Editor } from "@tiptap/core";
import type { HostToWebviewPayloadMap } from "../../shared/messageTypes";

/** What a host-message handler can reach at dispatch time. */
export interface HostMessageContext {
  /** The TipTap editor, or null before it is initialized. */
  getEditor(): Editor | null;
  /** VS Code API for replies. */
  vscode: { postMessage(message: unknown): void };
  /** Current raw YAML frontmatter, or null when the document has none. */
  getCurrentFrontmatter(): string | null;
}

/** An incoming host message whose payload has no typed map entry. */
export type HostMessage = { type: string; [key: string]: unknown };

type TypedHostMessage<K extends keyof HostToWebviewPayloadMap> = {
  type: K;
} & HostToWebviewPayloadMap[K];

type AnyHandler = (message: HostMessage, ctx: HostMessageContext) => void;

const handlers = new Map<string, AnyHandler[]>();

/**
 * Handle every host message of `type`. The payload is typed from
 * `HostToWebviewPayloadMap` when the type has an entry there. Returns a
 * function that unregisters the handler.
 */
export function onHostMessage<K extends keyof HostToWebviewPayloadMap>(
  type: K,
  handler: (message: TypedHostMessage<K>, ctx: HostMessageContext) => void,
): () => void;
export function onHostMessage(
  type: string,
  handler: (message: HostMessage, ctx: HostMessageContext) => void,
): () => void;
export function onHostMessage(type: string, handler: AnyHandler): () => void {
  const list = handlers.get(type) ?? [];
  list.push(handler);
  handlers.set(type, list);
  return () => {
    const current = handlers.get(type);
    if (!current) return;
    const next = current.filter((h) => h !== handler);
    if (next.length) handlers.set(type, next);
    else handlers.delete(type);
  };
}

const responders = new Map<string, AnyHandler>();

/**
 * Set the single responder for a reply type, replacing any previous one;
 * `undefined` clears it. For request/response flows where only the latest
 * requester should receive the reply (it replaces the old
 * callback slots). Use `onHostMessage` for broadcast-style
 * messages with several independent consumers.
 */
export function setHostResponder<K extends keyof HostToWebviewPayloadMap>(
  type: K,
  handler:
    | ((message: TypedHostMessage<K>, ctx: HostMessageContext) => void)
    | undefined,
): void;
export function setHostResponder(
  type: string,
  handler: AnyHandler | undefined,
): void;
export function setHostResponder(
  type: string,
  handler: AnyHandler | undefined,
): void {
  if (handler) responders.set(type, handler);
  else responders.delete(type);
}

function runHandler(
  handler: AnyHandler,
  message: HostMessage,
  ctx: HostMessageContext,
): void {
  try {
    handler(message, ctx);
  } catch (err) {
    console.error(`[Flow] host message "${message.type}" handler failed:`, err);
  }
}

/**
 * Deliver `message` to every handler registered for its type, then to its
 * responder if one is set. Returns false when there is neither. A throwing
 * handler is logged and does not stop the others.
 */
export function dispatchHostMessage(
  message: HostMessage,
  ctx: HostMessageContext,
): boolean {
  const list = handlers.get(message.type) ?? [];
  const responder = responders.get(message.type);
  if (list.length === 0 && !responder) return false;
  for (const handler of [...list]) runHandler(handler, message, ctx);
  if (responder) runHandler(responder, message, ctx);
  return true;
}

/** Test-only: drop every registration and responder. */
export function _resetHostMessageRouterForTest(): void {
  handlers.clear();
  responders.clear();
}
