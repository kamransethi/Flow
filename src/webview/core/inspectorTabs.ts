/**
 * Inspector tab registry (Phase 4).
 *
 * The Inspector is one right-hand panel with tabs. Each tab's content lives in
 * its own feature module and registers here, so `core/` never imports
 * `features/` and feature modules never import each other.
 */

export type InspectorTabId =
  | "outline"
  | "properties"
  | "links"
  | "localGraph"
  | "issues"
  | "review"
  | "ai";

export interface InspectorTabInstance {
  dispose(): void;
  /** Called when the tab becomes visible or the document changed. */
  refresh?(): void;
}

export interface InspectorTab {
  id: InspectorTabId;
  label: string;
  /** Codicon name (see `shared/iconRef.ts`). */
  icon: string;
  /** Lower numbers come first. */
  order: number;
  mount(container: HTMLElement): InspectorTabInstance;
  /**
   * False hides the tab (the AI tab while text AI is off). Call
   * `notifyInspectorTabsChanged` when the answer changes.
   */
  isAvailable?: () => boolean;
}

const tabs = new Map<InspectorTabId, InspectorTab>();
const changeListeners = new Set<() => void>();

export function registerInspectorTab(tab: InspectorTab): void {
  tabs.set(tab.id, tab);
}

/** The registered tabs that are available now, in order. */
export function listInspectorTabs(): InspectorTab[] {
  return [...tabs.values()]
    .filter((tab) => tab.isAvailable?.() ?? true)
    .sort((a, b) => a.order - b.order);
}

/** Tells the panel shell that a tab's availability changed. */
export function notifyInspectorTabsChanged(): void {
  changeListeners.forEach((listener) => listener());
}

/** Calls `listener` when tab availability changes; returns the unsubscribe. */
export function onInspectorTabsChange(listener: () => void): () => void {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

export function clearInspectorTabsForTest(): void {
  tabs.clear();
}
