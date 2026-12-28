import type { SettingRegistryEntry } from "./settingsRegistryTypes";

/** Flow Sheets settings (spec 231); spread into SETTINGS_REGISTRY. */
export const SHEET_SETTINGS: SettingRegistryEntry[] = [
  {
    key: "sheet.identity",
    configField: "sheetIdentity",
    type: "string",
    default: "",
    markdownDescription:
      "**Flow Sheets identity**: your name for the Mine and Needs my decision presets. Matches owner, assignee and decision owner exactly (wikilink and alias stripped, case-insensitive). Leave empty to open on Team.",
    uiVisible: true,
  },
];
