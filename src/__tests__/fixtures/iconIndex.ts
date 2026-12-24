/**
 * Minimal `dist/icons/index.json` (spec 121 § C2) for icon catalog and
 * unknown-panel-icon lint tests.
 */

import {
  createIconCatalog,
  type IconCatalog,
} from "../../services/markdownSyntax/iconCatalog";

/** bit0 regular, bit3 bold (PHOSPHOR_WEIGHTS order). */
const ROCKET_MASK = 0b001001;

export const ICON_INDEX_FIXTURE = {
  version: 1,
  sets: [
    { id: "codicon", label: "Codicons", count: 3, categories: [] },
    { id: "ph", label: "Phosphor", count: 2, categories: [] },
    { id: "fa6-solid", label: "Font Awesome Solid", count: 1, categories: [] },
  ],
  icons: [
    ["codicon", "check", "ok done", "general", 0],
    ["codicon", "warning", "alert", "general", 0],
    ["codicon", "rocket", "launch", "general", 0],
    ["ph", "rocket", "launch space", "objects", ROCKET_MASK],
    // Base name that itself ends in a weight-like suffix, regular only.
    ["ph", "traffic-light", "signal", "maps", 0b000001],
    ["fa6-solid", "house", "home", "", 0],
  ],
};

export function fixtureIconCatalog(): IconCatalog {
  const catalog = createIconCatalog(ICON_INDEX_FIXTURE);
  if (!catalog) throw new Error("ICON_INDEX_FIXTURE is invalid");
  return catalog;
}
