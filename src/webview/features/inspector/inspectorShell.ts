/**
 * The Inspector: one resizable right-hand panel with tabs.
 *
 * The shell owns the panel chrome (header, tab strip, resize, open state) and
 * mounts whatever tabs are registered in `core/inspectorTabs.ts`. Tab content
 * lives in the tab modules; document data reaches them through the store.
 */

import {
  notifyInspectorChange,
  registerInspectorHost,
} from "../../core/inspectorHost";
import {
  listInspectorTabs,
  onInspectorTabsChange,
  type InspectorTab,
  type InspectorTabId,
  type InspectorTabInstance,
} from "../../core/inspectorTabs";
import {
  createSidePanel,
  SIDE_PANEL_DEFAULT_WIDTH,
  SIDE_PANEL_MAX_WIDTH,
  SIDE_PANEL_MIN_WIDTH,
  type SidePanelHandle,
} from "../../core/uiDomPanels";
import { createTabs } from "../../core/uiDomControls";
import { createInlineError } from "../../core/uiDomFields";
import type { VsCodeApi } from "../../utils/vscodeApi";
import { debounce } from "../../utils/debounce";
import { createDiffOverlay } from "./diffOverlay";
import {
  InspectorStore,
  setCurrentInspectorStore,
  type GitCommit,
  type InspectorCallbacks,
  type NavigationReferences,
  type TocPaneAnchor,
} from "./inspectorStore";
import { outlineSignature } from "./outlineTree";

/**
 * Preference shared with `editor.ts`, which restores it on load and writes it
 * after the toolbar toggle. The name predates the Inspector.
 */
const OPEN_STORAGE_KEY = "flowOutlinePaneVisible";
const TAB_STORAGE_KEY = "flow.inspector-active-tab";
const LEGACY_TAB_STORAGE_KEY = "flow.toc-active-tab";
const WIDTH_STORAGE_KEY = "flow.inspector-width";

/** Tabs beyond this many show only the selected tab's label. */
const MAX_LABELLED_TABS = 3;
const REFRESH_DELAY_MS = 300;

/** Tab names the navigation pane used before the Inspector. */
type LegacyNavigationTab = "headings" | "search";
type InspectorTabRequest = InspectorTabId | LegacyNavigationTab;

export type InspectorOptions = InspectorCallbacks & {
  mount: HTMLElement;
};

export type InspectorController = {
  update(anchors: TocPaneAnchor[]): void;
  setActiveTab(tab: InspectorTabRequest): void;
  getActiveTab(): InspectorTabId | null;
  setReferences(references: NavigationReferences): void;
  setStatusMessage(message: string | null): void;
  /** Show or hide without changing the remembered preference. */
  setVisible(visible: boolean): void;
  toggle(): void;
  isVisible(): boolean;
  setFrontmatter(yaml: string | null): void;
  setGitHistory(commits: GitCommit[]): void;
  showDiffOverlay(original: string, modified: string, label: string): void;
  /** Kept for callers that still wire the retired Search tab; does nothing. */
  setSearchResults(results: unknown[]): void;
  /** Kept for callers that still wire the retired Search tab; always empty. */
  getFilterQuery(): string;
  destroy(): void;
};

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable; the preference is just not remembered.
  }
}

function toTabId(tab: InspectorTabRequest): InspectorTabId {
  return tab === "headings" || tab === "search" ? "outline" : tab;
}

function initialTabId(tabs: InspectorTab[]): InspectorTabId | null {
  const saved =
    readStorage(TAB_STORAGE_KEY) ?? readStorage(LEGACY_TAB_STORAGE_KEY);
  const wanted = saved ? toTabId(saved as InspectorTabRequest) : null;
  if (wanted && tabs.some((t) => t.id === wanted)) return wanted;
  return tabs[0]?.id ?? null;
}

export function createInspector(
  { mount, ...callbacks }: InspectorOptions,
  vscode: VsCodeApi = null,
): InspectorController {
  const store = new InspectorStore(vscode, callbacks);
  setCurrentInspectorStore(store);

  const diffOverlay = createDiffOverlay();
  let open = false;
  let tabs: InspectorTab[] = [];
  let activeId: InspectorTabId | null = null;
  let tabsRoot: HTMLElement | null = null;
  let tabPanels = new Map<InspectorTabId, HTMLElement>();
  let tabButtons = new Map<InspectorTabId, HTMLElement>();
  const instances = new Map<InspectorTabId, InspectorTabInstance>();
  let outlineKey = "";

  const panel: SidePanelHandle = createSidePanel({
    title: "Properties",
    side: "right",
    resizable: true,
    closeLabel: "Close Properties",
    onClose: () => setOpen(false, true),
  });
  // `toc-pane` is still what presentation mode hides it by.
  panel.el.classList.add("inspector", "toc-pane");
  panel.el.inert = true;

  const status = document.createElement("div");
  status.className = "inspector-status";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  status.hidden = true;
  const tabsHost = document.createElement("div");
  tabsHost.className = "inspector-tabs-host";
  panel.body.append(status, tabsHost);
  mount.append(panel.el);

  // ── Width ────────────────────────────────────────────────────────────────

  const handle = panel.el.querySelector<HTMLElement>(".ui-side-panel-resizer");
  const applyWidth = (width: number): void => {
    const next = Math.min(
      SIDE_PANEL_MAX_WIDTH,
      Math.max(SIDE_PANEL_MIN_WIDTH, Math.round(width)),
    );
    panel.el.style.setProperty("--ui-side-panel-width", `${next}px`);
    handle?.setAttribute("aria-valuenow", String(next));
  };
  const saveWidth = (): void => {
    const width = handle?.getAttribute("aria-valuenow");
    if (width) writeStorage(WIDTH_STORAGE_KEY, width);
  };
  const savedWidth = Number.parseInt(readStorage(WIDTH_STORAGE_KEY) ?? "", 10);
  applyWidth(
    Number.isFinite(savedWidth) ? savedWidth : SIDE_PANEL_DEFAULT_WIDTH,
  );

  // Dragging resizes the width every frame, so the open/close transition is
  // switched off for the duration.
  const endResize = (): void => {
    panel.el.classList.remove("is-resizing");
    document.removeEventListener("mouseup", endResize);
    saveWidth();
  };
  const onResizeStart = (): void => {
    panel.el.classList.add("is-resizing");
    document.addEventListener("mouseup", endResize);
  };
  handle?.addEventListener("mousedown", onResizeStart);
  handle?.addEventListener("keyup", saveWidth);

  // ── Tabs ─────────────────────────────────────────────────────────────────

  const showMountError = (id: InspectorTabId, error: unknown): void => {
    const container = tabPanels.get(id);
    if (!container) return;
    container.replaceChildren(
      createInlineError({
        message: "Could not load this tab",
        reason: error instanceof Error ? error.message : undefined,
        onRetry: () => {
          container.replaceChildren();
          mountTab(id);
        },
      }),
    );
  };

  const mountTab = (id: InspectorTabId): void => {
    if (instances.has(id)) return;
    const def = tabs.find((t) => t.id === id);
    const container = tabPanels.get(id);
    if (!def || !container) return;
    try {
      instances.set(id, def.mount(container));
    } catch (error) {
      showMountError(id, error);
    }
  };

  const showTab = (id: InspectorTabId): void => {
    mountTab(id);
    instances.get(id)?.refresh?.();
  };

  const disposeTabs = (): void => {
    instances.forEach((instance) => instance.dispose());
    instances.clear();
    tabsRoot?.remove();
    tabsRoot = null;
    tabPanels = new Map();
    tabButtons = new Map();
  };

  const onTabChange = (value: string): void => {
    activeId = value as InspectorTabId;
    writeStorage(TAB_STORAGE_KEY, activeId);
    showTab(activeId);
    notifyInspectorChange();
  };

  const buildTabs = (): void => {
    disposeTabs();
    tabs = listInspectorTabs();
    activeId = initialTabId(tabs);
    if (!activeId) return;

    tabPanels = new Map(
      tabs.map((tab) => {
        const el = document.createElement("div");
        el.className = "inspector-tab-panel";
        el.dataset.tab = tab.id;
        return [tab.id, el] as const;
      }),
    );
    const root = createTabs({
      label: "Properties sections",
      size: "sm",
      className: "inspector-tabs",
      value: activeId,
      tabs: tabs.map((t) => ({ value: t.id, label: t.label, icon: t.icon })),
      panels: Object.fromEntries(tabPanels),
      onChange: onTabChange,
    });
    const compact = tabs.length > MAX_LABELLED_TABS;
    root.dataset.compact = String(compact);
    root.querySelectorAll<HTMLElement>('[role="tab"]').forEach((button, i) => {
      const tab = tabs[i]!;
      button.dataset.tab = tab.id;
      tabButtons.set(tab.id, button);
      if (compact) {
        button.setAttribute("aria-label", tab.label);
        button.title = tab.label;
      }
    });
    tabsRoot = root;
    tabsHost.replaceChildren(root);
    showTab(activeId);
  };

  const selectTab = (requested: InspectorTabRequest): void => {
    const id = toTabId(requested);
    const button = tabButtons.get(id);
    if (!button) return;
    if (activeId === id) showTab(id);
    else button.click();
  };

  const tabsChanged = (): boolean => {
    const next = listInspectorTabs();
    return (
      next.length !== tabs.length || next.some((t, i) => t.id !== tabs[i]?.id)
    );
  };

  // ── Open state ───────────────────────────────────────────────────────────

  const setOpen = (next: boolean, remember: boolean): void => {
    const changed = open !== next;
    open = next;
    panel.el.classList.toggle("is-open", next);
    panel.el.inert = !next;
    mount.classList.toggle("toc-pane-visible", next);
    if (remember) writeStorage(OPEN_STORAGE_KEY, String(next));
    if (next) {
      // Tabs registered after the Inspector was created appear on first open.
      if (tabsChanged()) buildTabs();
      else if (activeId) showTab(activeId);
    }
    if (changed) notifyInspectorChange();
  };

  // Headings change as the user types; refresh the visible tab once they pause.
  const scheduleActiveRefresh = debounce(() => {
    if (open && activeId) instances.get(activeId)?.refresh?.();
  }, REFRESH_DELAY_MS);

  buildTabs();
  // A tab that becomes available or unavailable (the AI tab) shows or goes now.
  const unsubscribeTabs = onInspectorTabsChange(() => {
    if (tabsChanged()) buildTabs();
  });

  const unregisterHost = registerInspectorHost({
    isOpen: () => open,
    toggle: () => setOpen(!open, true),
    open: (tab) => {
      if (tab) selectTab(tab);
      setOpen(true, true);
    },
    requestWorkingDiff: () => store.callbacks.onWorkingDiffRequest?.(),
  });

  return {
    update(anchors) {
      const key = outlineSignature(anchors);
      store.setAnchors(anchors);
      if (key !== outlineKey) {
        outlineKey = key;
        scheduleActiveRefresh();
      }
    },
    setActiveTab: selectTab,
    getActiveTab: () => activeId,
    setReferences: (references) => store.setReferences(references),
    setStatusMessage(message) {
      status.textContent = message ?? "";
      status.hidden = !message;
    },
    setVisible: (visible) => setOpen(visible, false),
    toggle: () => setOpen(!open, true),
    isVisible: () => open,
    setFrontmatter: (yaml) => store.setFrontmatter(yaml),
    setGitHistory: (commits) => store.setHistory(commits),
    showDiffOverlay: (original, modified, label) =>
      diffOverlay.show(original, modified, label),
    setSearchResults: () => {},
    getFilterQuery: () => "",
    destroy() {
      unregisterHost();
      unsubscribeTabs();
      scheduleActiveRefresh.cancel();
      handle?.removeEventListener("mousedown", onResizeStart);
      handle?.removeEventListener("keyup", saveWidth);
      document.removeEventListener("mouseup", endResize);
      diffOverlay.hide();
      disposeTabs();
      store.dispose();
      setCurrentInspectorStore(null);
      mount.classList.remove("toc-pane-visible");
      panel.destroy();
    },
  };
}
