import { logInfo, logWarn } from "../core/logger";
import {
  inspectExtensionConfigValue,
  updateExtensionConfigValueAt,
} from "./extensionConfig";
import { planThemeMigration } from "./themeSetting";

/**
 * One-time copy of the deprecated `themeOverride` value onto `theme`, at the
 * scope it was set. Idempotent (does nothing once `theme` is set) and never
 * throws: failures are logged and the legacy fallback in `getExtensionConfig`
 * keeps the user's theme working.
 */
export async function migrateLegacyThemeSetting(): Promise<void> {
  try {
    const steps = planThemeMigration(
      inspectExtensionConfigValue("theme"),
      inspectExtensionConfigValue("themeOverride"),
    );
    for (const step of steps) {
      await updateExtensionConfigValueAt("theme", step.value, step.target);
      logInfo(
        "[Flow][Settings]",
        `Migrated themeOverride to theme ("${step.value}", ${step.target}).`,
      );
    }
  } catch (err) {
    logWarn(
      "[Flow][Settings]",
      `Theme setting migration skipped: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}
