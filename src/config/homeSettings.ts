import type { SettingRegistryEntry } from "./settingsRegistryTypes";

/** Flow Home settings; spread into SETTINGS_REGISTRY. */
export const HOME_SETTINGS: SettingRegistryEntry[] = [
  {
    key: "home.enabled",
    configField: "homeEnabled",
    type: "boolean",
    default: true,
    markdownDescription:
      "**Deprecated**: Flow Home is always available in the Activity Bar. This setting is kept only so existing `settings.json` files stay valid; its value is ignored.",
    deprecationMessage:
      "Deprecated: Flow Home is always available and this setting is ignored. You can remove it from settings.json.",
    uiVisible: false,
  },
  {
    key: "home.share.enabled",
    configField: "homeShareEnabled",
    type: "boolean",
    default: false,
    description:
      "Enable the experimental Share strip and card in Flow Home. Disabled by default while this feature is unfinished.",
    uiVisible: false,
  },
];
