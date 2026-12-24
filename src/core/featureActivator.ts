/**
 * One shape for every extension feature's activation (ADR 0011).
 * `extension.ts` holds an ordered list of these and runs it once.
 */

import type * as vscode from "vscode";
import { logError } from "./logger";

export interface ActivationContext {
  readonly extensionContext: vscode.ExtensionContext;
  /** Registers disposables for cleanup on deactivation. */
  subscribe(...disposables: vscode.Disposable[]): void;
}

export interface FeatureActivator {
  readonly id: string;
  activate(ctx: ActivationContext): void | Promise<void>;
}

/**
 * Runs the activators in list order. An async activator is not awaited, so a
 * slow feature never delays the next one; its rejection is logged, not thrown.
 * A synchronous throw propagates, as it did before activators existed.
 */
export function activateFeatures(
  activators: readonly FeatureActivator[],
  extensionContext: vscode.ExtensionContext,
): void {
  const ctx: ActivationContext = {
    extensionContext,
    subscribe: (...disposables) => {
      extensionContext.subscriptions.push(...disposables);
    },
  };

  for (const activator of activators) {
    const result = activator.activate(ctx);
    if (result) {
      result.catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        logError(`[Activation][${activator.id}]`, msg, { toast: false });
      });
    }
  }
}
