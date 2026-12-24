/**
 * VS Code adapter for the shared headless vault engine (ADR 0022): maps
 * extension settings and the shared output-channel logger to the engine's
 * small config/log hooks. No graph logic lives here.
 */

import { getExtensionConfig } from "../../config/extensionConfig";
import { logError, logInfo, logWarn } from "../../core/logger";
import type { VaultEngineOptions } from "../../core/graph/engineOptions";

export function hostEngineOptions(): VaultEngineOptions {
  return {
    getConfig: () => {
      const cfg = getExtensionConfig();
      return {
        fullTextSearch: cfg.indexerFullTextSearch,
        linkGuardianIgnore: cfg.linkGuardianIgnore,
      };
    },
    log: (level, scope, message) => {
      if (level === "info") logInfo(scope, message);
      else if (level === "warn") logWarn(scope, message);
      else logError(scope, message, { toast: false });
    },
  };
}
