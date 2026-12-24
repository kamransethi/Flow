/**
 * Index page state (spec 165 part B): asks the host for the semantic
 * status, polls every second while the model downloads or the
 * index builds, and folds the Index page messages into the settings bag.
 */

import { useEffect } from "react";
import { MessageType } from "../../../shared/messageTypes";
import { postSettingsMessage } from "./settingsMessaging";

export const SEMANTIC_ENABLED_KEY = "indexer.semantic.enabled";
/** Status poll while the semantic index downloads or builds. */
const SEMANTIC_POLL_MS = 1000;

export function requestSemanticStatus(): void {
  postSettingsMessage(MessageType.SETTINGS_SEMANTIC_GET_STATUS, {});
}

/** After the toggle: the host starts or stops the service, then polling takes over. */
export function requestSemanticStatusSoon(): void {
  window.setTimeout(requestSemanticStatus, SEMANTIC_POLL_MS);
}

export function useSemanticStatusPolling(
  activePage: string,
  settings: Record<string, unknown>,
): void {
  const phase = (settings._semanticStatus as { phase?: string } | undefined)
    ?.phase;
  const busy = phase === "downloading" || phase === "indexing";
  useEffect(() => {
    if (activePage !== "indexer" || !busy) return;
    const timer = window.setInterval(requestSemanticStatus, SEMANTIC_POLL_MS);
    return () => window.clearInterval(timer);
  }, [activePage, busy]);
}

type SettingsBag = Record<string, unknown>;

/**
 * How an Index page message changes the settings bag, or undefined when the
 * message is not for the Index page. Graph stats merge into `_indexerStats`
 * only; the semantic status has its own `_semanticStatus`.
 */
export function indexPageUpdate(
  msg: SettingsBag | undefined,
): ((prev: SettingsBag) => SettingsBag) | undefined {
  switch (msg?.type) {
    case MessageType.SETTINGS_INDEXER_STATS_RESULT:
      return (prev) => ({
        ...prev,
        _indexerStats: msg,
        _indexerError: msg.error ?? null,
      });
    case MessageType.SETTINGS_INDEXER_REBUILD_RESULT:
      return (prev) => ({
        ...prev,
        _indexerRebuildResult: msg,
        _indexerRebuilding: false,
      });
    case MessageType.SETTINGS_SEMANTIC_STATUS:
      return (prev) => ({ ...prev, _semanticStatus: msg });
    case MessageType.SETTINGS_GRAPH_STATS_RESULT: {
      if (msg.error) return undefined;
      const stats: SettingsBag = { ...msg };
      delete stats.type;
      return (prev) => ({
        ...prev,
        _indexerStats: {
          ...(prev._indexerStats as SettingsBag | undefined),
          ...stats,
        },
        _indexerError: null,
      });
    }
    default:
      return undefined;
  }
}
