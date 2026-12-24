/**
 * A collapsible section inside an Inspector tab. Built on `<details>` so the
 * header is keyboard-operable and announced as expandable; the open state is
 * remembered per group id.
 */

import { createBadge, createIcon } from "../../core/uiDomButtons";

const STORAGE_KEY = "flow.inspector-collapsed-groups";

function readCollapsed(): Set<string> {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = stored ? JSON.parse(stored) : [];
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set();
  }
}

function writeCollapsed(ids: Set<string>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...ids]));
  } catch {
    // Storage can be unavailable; the group just forgets its state.
  }
}

export interface InspectorGroupOptions {
  /** Stable id used to remember whether the group is collapsed. */
  id: string;
  title: string;
  /** Shown in a badge next to the title; omit for none. */
  count?: number;
}

export interface InspectorGroup {
  el: HTMLDetailsElement;
  body: HTMLElement;
  setCount(count: number | null): void;
}

export function createInspectorGroup(
  opts: InspectorGroupOptions,
): InspectorGroup {
  const el = document.createElement("details");
  el.className = "inspector-group";
  el.dataset.group = opts.id;
  el.open = !readCollapsed().has(opts.id);

  const summary = document.createElement("summary");
  summary.className = "inspector-group-header";
  const chevron = createIcon("chevron-right", 16);
  chevron.classList.add("inspector-group-chevron");
  const title = document.createElement("span");
  title.className = "inspector-group-title";
  title.textContent = opts.title;
  summary.append(chevron, title);

  let badge: HTMLElement | null = null;
  const setCount = (count: number | null): void => {
    badge?.remove();
    badge = null;
    if (count === null) return;
    badge = createBadge(String(count), { size: "sm" });
    summary.append(badge);
  };
  setCount(opts.count ?? null);

  // The native toggle is replaced so the state is persisted in one place and
  // behaves the same where `<details>` activation is not implemented.
  summary.addEventListener("click", (event) => {
    event.preventDefault();
    el.open = !el.open;
    const collapsed = readCollapsed();
    if (el.open) collapsed.delete(opts.id);
    else collapsed.add(opts.id);
    writeCollapsed(collapsed);
  });

  const body = document.createElement("div");
  body.className = "inspector-group-body";
  el.append(summary, body);
  return { el, body, setCount };
}
