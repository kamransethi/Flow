import { migrateLegacyAiSettings } from "../../config/aiConnectionMigration";
import { migrateLegacyThemeSetting } from "../../config/themeMigration";
import type { FeatureActivator } from "../../core/featureActivator";
import { initializeLogger } from "../../core/logger";
import { registerLoggingStatusBar } from "../loggingStatusBar";

export const loggingActivator: FeatureActivator = {
  id: "logging",
  activate: ({ extensionContext }) => {
    // Shared "Flow" output channel for Git sync, environment setup,
    // installs, and document export — see src/core/logger.ts.
    initializeLogger(extensionContext);
    registerLoggingStatusBar(extensionContext);
    // Needs the logger above. Not awaited: readers fall back to the legacy
    // key until the copy lands, so nothing depends on it finishing first.
    void migrateLegacyThemeSetting();
    void migrateLegacyAiSettings();
  },
};
