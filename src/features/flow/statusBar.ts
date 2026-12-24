import type * as vscode from "vscode";
import {
  getProgressState,
  setErrorCallback,
  setProgressPushCallback,
} from "./flowCallbacks";
import { getWikilinkDocuments } from "./flowWikilinkQueries";
import { wikilinkDatabases, type ProgressState } from "./flowState";
import { eventBus } from "../../core/eventBus";
import { getExtensionConfig } from "../../config/extensionConfig";
import { getOutputChannel, log } from "../../core/logger";
import {
  updateFlowStatus,
  type GraphStatus,
} from "../../services/flowStatusState";

/**
 * Publishes the knowledge-graph indexer's progress to the shared Flow status
 * state; the Graph status bar item (`flow.status.graph`, features/flowStatusBar.ts)
 * renders it together with the broken-link count.
 */

interface Throttle {
  trigger: () => void;
  dispose: () => void;
}

/**
 * The shared "Flow" output channel owned by core/logger.ts (one channel,
 * not a second one with the same name). Link-guardian features (rename/delete
 * guards, current-file link repair — always on, independent of the KG feature
 * flag) log into it regardless of whether `initializeFlowStatusBar` has run.
 */
export function getFlowOutputChannel(): vscode.OutputChannel {
  return getOutputChannel();
}

// ─── Pure functions (exported for unit tests) ─────────────────────────────────

/**
 * The Graph slice for an indexer progress snapshot. An error sticks until the
 * next activation, as before.
 */
export function computeGraphProgress(
  previousPhase: GraphStatus["phase"],
  state: ProgressState,
  docCount: number,
): Pick<GraphStatus, "phase" | "indexDone" | "indexTotal" | "docCount"> {
  const phase =
    previousPhase === "error" || previousPhase === "disabled"
      ? previousPhase
      : state.phase;
  return {
    phase,
    indexDone: state.indexDone,
    indexTotal: state.indexTotal,
    docCount,
  };
}

/**
 * Create a throttle that fires at most once per intervalMs, but always fires
 * a deferred call after the last invocation in a burst.
 */
export function createThrottle(fn: () => void, intervalMs = 1000): Throttle {
  let lastFired = 0;
  let pending: ReturnType<typeof setTimeout> | null = null;

  const trigger = (): void => {
    const now = Date.now();
    if (now - lastFired >= intervalMs) {
      lastFired = now;
      fn();
    } else if (pending === null) {
      pending = setTimeout(
        () => {
          pending = null;
          lastFired = Date.now();
          fn();
        },
        intervalMs - (now - lastFired),
      );
    }
  };

  const dispose = (): void => {
    if (pending !== null) {
      clearTimeout(pending);
      pending = null;
    }
  };

  return { trigger, dispose };
}

// ─── Initialization ───────────────────────────────────────────────────────────

/** Wire the indexer's progress and error callbacks to the Graph status. */
export function initializeFlowStatusBar(
  context: vscode.ExtensionContext,
): void {
  const { indexerEnabled, knowledgeGraphEnabled } = getExtensionConfig();
  if (!(indexerEnabled || knowledgeGraphEnabled)) {
    updateFlowStatus("graph", { phase: "disabled" });
    return;
  }

  let phase: GraphStatus["phase"] = "idle";
  const publish = (): void => {
    const patch = computeGraphProgress(
      phase,
      getProgressState(),
      getWikilinkDocuments().length,
    );
    phase = patch.phase;
    updateFlowStatus("graph", patch);
  };
  updateFlowStatus("graph", {
    phase: "idle",
    building: wikilinkDatabases.size === 0,
  });
  publish();
  // "Building index…" until the persisted graph has loaded (spec 172).
  const unsubReady = eventBus.on("flow:graph-ready", () => {
    updateFlowStatus("graph", { building: false });
  });
  context.subscriptions.push({ dispose: unsubReady });

  const throttle = createThrottle(publish, 1000);
  setProgressPushCallback(throttle.trigger);
  context.subscriptions.push({ dispose: throttle.dispose });

  setErrorCallback((errorMessage: string) => {
    phase = "error";
    // Background work the user didn't trigger: the Graph item's error
    // background is the signal (DESIGN.md § 8.1), not a toast.
    log("[Flow][Index]", "error", errorMessage);
    updateFlowStatus("graph", { phase: "error", errorMessage });
  });
}
