import type { SettingRegistryEntry } from "./settingsRegistryTypes";

/** Skills Library settings; spread into SETTINGS_REGISTRY. */
export const SKILLS_SETTINGS: SettingRegistryEntry[] = [
  {
    key: "skills.marketplace.enabled",
    configField: "skillsMarketplaceEnabled",
    type: "boolean",
    default: false,
    description:
      "Enable the experimental Skills Library marketplace. Disabled by default while this feature is unfinished.",
    uiVisible: false,
  },
];
