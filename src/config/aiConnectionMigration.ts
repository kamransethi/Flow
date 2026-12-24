import { logInfo, logWarn } from "../core/logger";
import {
  inspectExtensionConfigValue,
  updateExtensionConfigValueAt,
} from "./extensionConfig";
import {
  planAiConnectionMigration,
  planIdeAgentModelMigration,
  type MigrationStep,
} from "./aiConnectionSetting";

const SCOPE = "[Flow][Settings]";

async function apply<T>(
  legacyKey: string,
  key: string,
  steps: MigrationStep<T>[],
): Promise<void> {
  for (const step of steps) {
    await updateExtensionConfigValueAt(key, step.value, step.target);
    logInfo(
      SCOPE,
      `Migrated ${legacyKey} to ${key} ("${String(step.value)}", ${step.target}).`,
    );
  }
}

/**
 * One-time copy of the deprecated `llmProvider` and `aiModel` values onto
 * `aiConnection` and `ideAgentModel` (spec 129, ADR 0016), at the scope each
 * was set. Idempotent and never throws: failures are logged and the legacy
 * fallback in `getExtensionConfig` keeps the user's choice working.
 */
export async function migrateLegacyAiSettings(): Promise<void> {
  try {
    await apply(
      "llmProvider",
      "aiConnection",
      planAiConnectionMigration(
        inspectExtensionConfigValue("aiConnection"),
        inspectExtensionConfigValue("llmProvider"),
      ),
    );
    await apply(
      "aiModel",
      "ideAgentModel",
      planIdeAgentModelMigration(
        inspectExtensionConfigValue("ideAgentModel"),
        inspectExtensionConfigValue("aiModel"),
      ),
    );
  } catch (err) {
    logWarn(
      SCOPE,
      `AI setting migration skipped: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}
