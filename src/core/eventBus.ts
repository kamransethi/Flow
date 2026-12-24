/**
 * Extension-side typed event bus.
 *
 * Singleton emitter that coordinates cross-component communication inside the
 * VS Code extension process. Replaces ad-hoc callback arrays scattered across
 * flow/index.ts, MarkdownEditorProvider.ts, and extension.ts.
 *
 * Usage:
 *   import { eventBus } from './core/eventBus';
 *
 *   // Subscribe
 *   const unsub = eventBus.on('document:renamed', e => { ... });
 *
 *   // Emit
 *   eventBus.emit({ type: 'document:renamed', ... });
 *
 *   // Cleanup (in deactivate)
 *   eventBus.dispose();
 */

import type * as vscode from "vscode";
import type { BusEvent, BusEventType, BusEventOf } from "./eventTypes";
import { logError, logWarn } from "./logger";

type Handler<T extends BusEventType> = (
  event: BusEventOf<T>,
) => void | Promise<void>;

interface Subscription {
  readonly eventType: BusEventType;
  readonly handler: Handler<BusEventType>;
}

class EventBus implements vscode.Disposable {
  private readonly _subscribers = new Map<
    BusEventType,
    Set<Handler<BusEventType>>
  >();
  private _disposed = false;

  /** Subscribe to an event type. Returns an unsubscribe function. */
  on<T extends BusEventType>(eventType: T, handler: Handler<T>): () => void {
    if (this._disposed) {
      logWarn(
        "[Flow][EventBus]",
        `Subscribing to '${eventType}' after disposal`,
      );
    }
    let set = this._subscribers.get(eventType);
    if (!set) {
      set = new Set();
      this._subscribers.set(eventType, set);
    }
    const h = handler as unknown as Handler<BusEventType>;
    set.add(h);
    return () => this._unsubscribe(eventType, h);
  }

  /** Subscribe once — automatically unsubscribes after first invocation. */
  once<T extends BusEventType>(eventType: T, handler: Handler<T>): () => void {
    // eslint-disable-next-line prefer-const
    let unsub: () => void;
    const wrapper: Handler<T> = (event) => {
      unsub();
      void (handler as (e: BusEventOf<T>) => void | Promise<void>)(event);
    };
    unsub = this.on(eventType, wrapper);
    return unsub;
  }

  /** Emit an event to all subscribers. Errors in handlers are caught and logged. */
  emit(event: BusEvent): void {
    if (this._disposed) return;
    const set = this._subscribers.get(event.type);
    if (!set || set.size === 0) return;
    for (const handler of [...set]) {
      try {
        const result = handler(event);
        if (result instanceof Promise) {
          result.catch((err) =>
            logError(
              "[Flow][EventBus]",
              `Async handler for '${event.type}' threw: ${err}`,
              { toast: false },
            ),
          );
        }
      } catch (err) {
        logError(
          "[Flow][EventBus]",
          `Handler for '${event.type}' threw: ${err}`,
          { toast: false },
        );
      }
    }
  }

  /** Number of active subscribers across all event types. */
  get subscriberCount(): number {
    let total = 0;
    for (const set of this._subscribers.values()) total += set.size;
    return total;
  }

  dispose(): void {
    this._disposed = true;
    this._subscribers.clear();
  }

  private _unsubscribe(
    eventType: BusEventType,
    handler: Handler<BusEventType>,
  ): void {
    this._subscribers.get(eventType)?.delete(handler);
  }
}

/** Extension-wide singleton event bus. Disposed in extension.deactivate(). */
export const eventBus = new EventBus();

/** Convenience re-export so callers don't need to import eventTypes separately. */
export type { BusEvent, BusEventType, BusEventOf, Subscription };
