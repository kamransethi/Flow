/**
 * The » menu entries for items that no longer fit on the toolbar row (spec
 * 124 FR-006): hidden items in toolbar order under their group name, with
 * labels and shortcuts instead of bare icons. The shared Menu has no
 * submenus, so a hidden menu (Export ▾, Table ▾, Ask AI ▾) becomes an inline
 * section named after it.
 */

import type { MenuEntry, MenuItemEntry } from "../core/uiDomOverlays";
import {
  resolveDynamic,
  type ToolbarGroupConfig,
  type ToolbarItem,
  type ToolbarPopupItem,
} from "./toolbarTypes";

export interface OverflowActions {
  /** Opens a popup item's surface anchored to ». */
  openPopup: (item: ToolbarPopupItem) => void;
  /** Opens the colour picker anchored to ». */
  openColour: () => void;
}

function itemEntries(item: ToolbarItem, actions: OverflowActions): MenuEntry[] {
  switch (item.type) {
    case "button": {
      const enabled = item.isEnabled ? item.isEnabled() : true;
      const toggle = item.isActive !== undefined;
      const entry: MenuItemEntry = {
        type: toggle ? "checkbox" : "item",
        id: item.id,
        label: resolveDynamic(item.label),
        icon: resolveDynamic(item.icon),
        shortcut: item.shortcut,
        checked: toggle ? Boolean(item.isActive?.()) : undefined,
        disabled: !enabled,
        disabledReason: enabled
          ? undefined
          : item.disabledReason && resolveDynamic(item.disabledReason),
        onSelect: () => item.run(),
      };
      return [entry];
    }
    case "menu":
      return resolveDynamic(item.entries);
    case "actions":
      return resolveDynamic(item.actions).map((action): MenuEntry => ({
        type: "item",
        id: action.id,
        label: action.label,
        icon: action.icon,
        danger: action.danger,
        onSelect: action.run,
      }));
    case "popup":
      return [
        {
          type: "item",
          id: item.id,
          label: item.overflowLabel ?? resolveDynamic(item.label),
          icon: resolveDynamic(item.icon),
          onSelect: () => actions.openPopup(item),
        },
      ];
    case "color":
      return [
        {
          type: "item",
          id: item.id,
          label: `${resolveDynamic(item.label)}…`,
          icon: resolveDynamic(item.icon),
          onSelect: actions.openColour,
        },
      ];
  }
}

/** A hidden menu gets a section of its own; everything else sits under its group. */
function sectionLabel(group: ToolbarGroupConfig, item: ToolbarItem): string {
  return item.type === "menu" || item.type === "actions"
    ? resolveDynamic(item.label)
    : group.label;
}

/**
 * Entries for the hidden items. `groups` holds only hidden items, in toolbar
 * order.
 */
export function overflowEntries(
  groups: readonly ToolbarGroupConfig[],
  actions: OverflowActions,
): MenuEntry[] {
  const entries: MenuEntry[] = [];
  let last: string | null = null;
  for (const group of groups) {
    for (const item of group.items) {
      const label = sectionLabel(group, item);
      const key = `${group.id}:${label}`;
      if (key !== last) {
        if (entries.length) entries.push({ type: "separator" });
        entries.push({ type: "label", label });
        last = key;
      }
      entries.push(...itemEntries(item, actions));
    }
  }
  return entries;
}
