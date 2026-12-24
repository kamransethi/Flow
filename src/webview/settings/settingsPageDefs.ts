/**
 * Settings Page Definitions
 *
 * Barrel export for all settings pages (types live in settingsPageTypes.ts).
 * Each tab lives in its own file under ./pages/ for maintainability.
 */

import { editorPage } from "./pages/editorPage";
import { aiPage } from "./pages/aiPage";
import { mediaPage } from "./pages/mediaPage";
import { exportPage } from "./pages/exportPage";
import { importPage } from "./pages/importPage";
import { indexerPage } from "./pages/indexerPage";
import { doctorPage } from "./pages/doctorPage";
import { SETTINGS_REGISTRY } from "../../config/settingsRegistry";

import type { PageDef } from "./settingsPageTypes";

export type { SettingDef, SettingGroup, PageDef } from "./settingsPageTypes";

export const quickPromptsPage: PageDef = {
  id: "quick-prompts",
  label: "Quick prompts (Beta)",
  icon: "zap",
  title: "Quick prompts (Beta)",
  description:
    "Configure the AI prompts shown in the editor toolbar and context menu.",
  keywords: ["ai", "prompt", "toolbar", "context menu"],
  groups: [],
};

export { editorPage, aiPage, mediaPage, exportPage, importPage, indexerPage };

/**
 * `default` on a `SettingDef` is optional — pages only need to hardcode one
 * when it can't come from the registry (e.g. `quickPromptsPage`, which has
 * no backing `flow.*` key). This applies `SETTINGS_REGISTRY`'s
 * default to every item whose `key` matches a registry entry and doesn't
 * already declare its own, so a setting's default value is defined exactly
 * once (spec 105 — page files previously hand-duplicated it, and drifted:
 * see `developerMode`, which was `true` here vs `false` in the registry).
 */
const REGISTRY_DEFAULTS = new Map(
  SETTINGS_REGISTRY.map((entry) => [entry.key, entry.default]),
);

function applyRegistryDefaults(pages: PageDef[]): PageDef[] {
  for (const page of pages) {
    for (const group of page.groups) {
      for (const item of group.items) {
        if (item.default === undefined && REGISTRY_DEFAULTS.has(item.key)) {
          item.default = REGISTRY_DEFAULTS.get(item.key);
        }
      }
    }
  }
  return pages;
}

export const pages: PageDef[] = applyRegistryDefaults([
  editorPage,
  aiPage,
  mediaPage,
  exportPage,
  importPage,
  indexerPage,
  doctorPage,
  quickPromptsPage,
]);
