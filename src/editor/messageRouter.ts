/**
 * Author: Flux Software
 *
 * Message router for the markdown editor provider.
 * Replaces the monolithic switch statement with a handler registry,
 * enabling domain-specific handler modules to register their own message types.
 */

import * as vscode from "vscode";
import type { LlmProvider } from "../features/llm/types";
import type { WebviewToHostPayloadMap } from "../shared/messageTypes";
import { logError, logWarn } from "../core/logger";

/** Context passed to every message handler. */
export interface HandlerContext {
  document: vscode.TextDocument;
  webview: vscode.Webview;
  getConfig: <T>(key: string, defaultValue: T) => T;
  /** Factory for an LLM provider instance configured from current extension settings. */
  createLlmProvider: () => LlmProvider;
  /** Sends NOTE_INDEX through the panel's coalescing publisher (READY path). */
  sendNoteIndex?: () => void;
}

/**
 * A function that handles a single message type.
 * The generic parameter T narrows the message payload beyond {type:string}.
 * Omit T to use the open-ended index signature for backward compatibility.
 */
export type MessageHandler<
  T extends Record<string, unknown> = Record<string, unknown>,
> = (
  message: { type: string } & T,
  ctx: HandlerContext,
) => void | Promise<void>;

/** A webview→host message of type K, payload from `WebviewToHostPayloadMap`. */
export type RoutedMessage<K extends keyof WebviewToHostPayloadMap> = {
  type: K;
} & WebviewToHostPayloadMap[K];

/** A handler whose message is typed from `WebviewToHostPayloadMap[K]`. */
export type TypedMessageHandler<K extends keyof WebviewToHostPayloadMap> = (
  message: RoutedMessage<K>,
  ctx: HandlerContext,
) => void | Promise<void>;

/** Registry + dispatcher for webview messages. */
export interface MessageRouter {
  /**
   * Register a handler for a specific message type. When the type has a
   * `WebviewToHostPayloadMap` entry the handler's message is typed from it
   * (no `message.x as T` casts); other types fall back to MessageHandler.
   */
  register<K extends keyof WebviewToHostPayloadMap>(
    type: K,
    handler: TypedMessageHandler<K>,
  ): void;
  register(type: string, handler: MessageHandler): void;
  /** Attempt to route a message. Returns true if a handler was found. */
  route(
    message: { type: string; [key: string]: unknown },
    ctx: HandlerContext,
  ): boolean;
}

/** Create a new message router instance. */
export function createMessageRouter(): MessageRouter {
  const handlers = new Map<string, MessageHandler>();

  return {
    register(type: string, handler: MessageHandler): void {
      if (handlers.has(type)) {
        logWarn(
          "[Flow][Router]",
          `MessageRouter: overwriting handler for "${type}"`,
        );
      }
      handlers.set(type, handler);
    },

    route(
      message: { type: string; [key: string]: unknown },
      ctx: HandlerContext,
    ): boolean {
      const handler = handlers.get(message.type);
      if (handler) {
        // A failing handler leaves the webview waiting for a reply — log it
        // through the shared logger (ADR 0010) so it is visible in Output.
        const report = (err: unknown): void => {
          logError(
            "[Flow][Router]",
            `handler for "${message.type}" failed: ${err instanceof Error ? err.message : String(err)}`,
            { toast: false },
          );
        };
        try {
          Promise.resolve(handler(message, ctx)).catch(report);
        } catch (err) {
          report(err);
        }
        return true;
      }
      return false;
    },
  };
}

/** Typed host→webview send; lives in src/core so services can use it too. */
export { postToWebview } from "../core/postToWebview";
