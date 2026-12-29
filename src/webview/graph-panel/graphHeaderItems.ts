/** Declared measured-overflow items and auxiliary menu entries for the graph header (ADR 0042). */
import type { PanelShellDomItem } from "../core/uiDomPanels";
import type { MenuEntry } from "../core/uiDomOverlays";
import { MessageType } from "../../shared/messageTypes";
import type { GraphWebviewToHostMessage } from "../../shared/messageTypes";

export interface GraphHeaderElements {
  searchRoot: HTMLElement;
  searchFocus: () => void;
  statusLine: HTMLElement;
  focusStatus: HTMLElement;
  exportButton: HTMLButtonElement;
  settingsToggle: HTMLButtonElement;
  issuesToggle: HTMLButtonElement;
  getSettingsToggle: () => HTMLButtonElement;
  getIssuesToggle: () => HTMLButtonElement;
}

export function graphHeaderItems(el: GraphHeaderElements): PanelShellDomItem[] {
  return [
    {
      id: "graph.search",
      slot: "primary",
      node: el.searchRoot,
      tier: "essential",
      rank: 1,
      menuGroup: "Find",
      label: "Find node",
      compact: "min",
      neverFold: true,
      onSelect: () => el.searchFocus(),
    },
    {
      id: "graph.count",
      slot: "primary",
      node: el.statusLine,
      tier: "decorative",
      rank: 1,
      menuGroup: "Find",
      label: () => el.statusLine.textContent?.trim() || "Node counts",
      hideInMenu: true,
    },
    {
      id: "graph.focus",
      slot: "primary",
      node: el.focusStatus,
      tier: "decorative",
      rank: 2,
      menuGroup: "Find",
      label: () => el.focusStatus.textContent?.trim() || "Focused node",
      hideInMenu: true,
    },
    {
      id: "graph.export",
      slot: "export",
      node: el.exportButton,
      tier: "standard",
      rank: 20,
      menuGroup: "Export",
      label: "Export as PNG",
      icon: "export",
    },
    {
      id: "graph.settings",
      slot: "actions",
      node: el.settingsToggle,
      tier: "standard",
      rank: 30,
      menuGroup: "View",
      label: "Graph settings",
      icon: "settings-gear",
      checked: () =>
        el.getSettingsToggle().getAttribute("aria-pressed") === "true",
    },
    {
      id: "graph.issues",
      slot: "actions",
      node: el.issuesToggle,
      tier: "standard",
      rank: 40,
      menuGroup: "Review",
      label: () =>
        el.getIssuesToggle().getAttribute("aria-label") || "Link health issues",
      icon: "warning",
      checked: () =>
        el.getIssuesToggle().getAttribute("aria-pressed") === "true",
    },
  ];
}

export function graphOverflowEntries(
  isGroupLocked: () => boolean,
  post: (message: GraphWebviewToHostMessage) => void,
): MenuEntry[] {
  const locked = isGroupLocked();
  return [
    {
      type: "item",
      id: "graph.groupLock",
      label: locked ? "Unlock editor group" : "Lock editor group",
      icon: locked ? "unlock" : "lock",
      onSelect: () =>
        post({
          type: MessageType.GRAPH_SET_GROUP_LOCK,
          payload: { locked: !locked },
        }),
    },
  ];
}
