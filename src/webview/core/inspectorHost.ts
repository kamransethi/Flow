/**
 * Entry points to the Inspector panel for code outside the feature that
 * builds it (toolbar, commands, other tabs).
 *
 * The panel itself lives in `features/inspector/`; `core/` cannot import
 * features, so the panel registers itself here when it is created. Until then
 * every call is a no-op and the Inspector reports closed.
 */

import type { InspectorTabId } from "./inspectorTabs";

export interface InspectorHost {
  isOpen(): boolean;
  toggle(): void;
  /** Open the panel, switching to `tab` when given. */
  open(tab?: InspectorTabId): void;
  /** Show the existing working-tree diff overlay for this document. */
  requestWorkingDiff?(): void;
}

let host: InspectorHost | null = null;
const listeners = new Set<() => void>();

/** Called by the Inspector when it is created. Returns the unregister function. */
export function registerInspectorHost(next: InspectorHost): () => void {
  host = next;
  return () => {
    if (host === next) host = null;
  };
}

export function toggleInspector(): void {
  host?.toggle();
}

export function openInspector(tab?: InspectorTabId): void {
  host?.open(tab);
}

export function isInspectorOpen(): boolean {
  return host?.isOpen() ?? false;
}

export function requestInspectorWorkingDiff(): void {
  host?.requestWorkingDiff?.();
}

/** Subscribe to open/close and active-tab changes. Returns the unsubscribe function. */
export function onInspectorChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Called by the Inspector after its open state or active tab changed. */
export function notifyInspectorChange(): void {
  listeners.forEach((listener) => listener());
}
