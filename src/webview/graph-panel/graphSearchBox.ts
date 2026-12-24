/**
 * The graph search box: input, shortcut hint, clear button, result count and
 * accessible result list. Pure matching lives in graphFind.ts.
 */
import { formatShortcutForPlatform } from "../../shared/editorCommandMeta";
import {
  createButton,
  createIcon,
  createIconButton,
} from "../core/uiDomButtons";
import { createInput } from "../core/uiDomFields";
import {
  formatFindStatus,
  nextMatchIndex,
  searchGraphNodes,
  type FindCandidate,
  type FindLink,
  type FindResult,
} from "./graphFind";

interface GraphSearchBoxOptions {
  onResults(
    query: string,
    results: readonly FindResult[],
    activeIndex: number,
  ): void;
  onFocusResult(result: FindResult, index: number): void;
}

interface GraphSearchBoxHandle {
  el: HTMLElement;
  input: HTMLInputElement;
  setData(nodes: readonly FindCandidate[], links: readonly FindLink[]): void;
  setDisabled(disabled: boolean): void;
  clear(): void;
  focus(): void;
}

function shortcutLabel(): string {
  const platform =
    typeof navigator !== "undefined" && /mac/i.test(navigator.platform)
      ? "mac"
      : "win";
  return formatShortcutForPlatform({ mod: true, key: "F" }, platform);
}

function reasonLabel(reason: FindResult["reason"]): string {
  switch (reason) {
    case "tag":
      return "Tag";
    case "folder":
      return "Folder";
    case "link":
      return "Link text";
    default:
      return "";
  }
}

export function createGraphSearchBox(
  opts: GraphSearchBoxOptions,
): GraphSearchBoxHandle {
  let nodes: readonly FindCandidate[] = [];
  let links: readonly FindLink[] = [];
  let results: FindResult[] = [];
  let activeIndex = -1;

  const root = document.createElement("div");
  root.className = "graph-find";
  root.setAttribute("role", "search");

  const input = createInput({
    type: "search",
    size: "sm",
    placeholder: "Search graph",
    ariaLabel: "Find node",
    className: "graph-find-input",
  });
  input.id = "graphFindInput";

  const kbd = document.createElement("kbd");
  kbd.className = "graph-find-kbd";
  kbd.textContent = shortcutLabel();
  kbd.setAttribute("aria-hidden", "true");

  const clearButton = createIconButton({
    icon: "close",
    label: "Clear search",
    size: "sm",
    extraClass: "graph-find-clear",
    onClick: () => {
      clear();
      input.focus();
    },
  });
  clearButton.id = "graphFindClear";
  clearButton.hidden = true;

  const count = document.createElement("span");
  count.className = "graph-find-count";
  count.id = "graphFindCount";
  count.setAttribute("aria-live", "polite");

  const resultList = document.createElement("div");
  resultList.className = "graph-find-results";
  resultList.id = "graphFindResults";
  resultList.setAttribute("role", "listbox");
  resultList.setAttribute("aria-label", "Search results");
  resultList.hidden = true;

  root.append(
    createIcon("search", 14),
    input,
    kbd,
    clearButton,
    count,
    resultList,
  );

  function renderList(): void {
    const hasQuery = input.value.trim().length > 0;
    resultList.hidden = !hasQuery || results.length === 0;
    clearButton.hidden = !hasQuery;
    kbd.hidden = hasQuery;
    if (resultList.hidden) {
      resultList.replaceChildren();
      return;
    }
    resultList.replaceChildren(
      ...results.map((result, index) => {
        const item = createButton({
          label: result.label,
          variant: "ghost",
          size: "sm",
          extraClass: "graph-find-result",
          onClick: () => {
            activeIndex = index;
            renderList();
            opts.onFocusResult(result, index);
          },
        });
        item.setAttribute("role", "option");
        item.setAttribute("aria-selected", String(index === activeIndex));
        item.dataset.resultId = result.id;
        if (index === activeIndex)
          item.classList.add("graph-find-result-active");
        const meta = document.createElement("span");
        meta.className = "graph-find-result-meta";
        const reason = reasonLabel(result.reason);
        const parts = [reason, result.folder, result.snippet ?? ""].filter(
          Boolean,
        );
        meta.textContent = parts.join(" \u00b7 ");
        if (meta.textContent) item.appendChild(meta);
        return item;
      }),
    );
  }

  function runSearch(focusFirst: boolean): void {
    const query = input.value;
    results = searchGraphNodes(nodes, links, query);
    if (activeIndex >= results.length) activeIndex = -1;
    if (focusFirst) activeIndex = results.length > 0 ? 0 : -1;
    count.textContent = formatFindStatus(query, activeIndex, results.length);
    root.dataset.state = !query.trim()
      ? "idle"
      : results.length
        ? "match"
        : "none";
    renderList();
    opts.onResults(query, results, activeIndex);
    if (focusFirst && activeIndex >= 0) {
      opts.onFocusResult(results[activeIndex], activeIndex);
    }
  }

  function clear(): void {
    input.value = "";
    results = [];
    activeIndex = -1;
    runSearch(false);
  }

  input.addEventListener("input", () => runSearch(true));
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      if (results.length === 0) return;
      activeIndex = nextMatchIndex(activeIndex, results.length, event.shiftKey);
      count.textContent = formatFindStatus(
        input.value,
        activeIndex,
        results.length,
      );
      renderList();
      opts.onFocusResult(results[activeIndex], activeIndex);
    } else if (event.key === "Escape" && input.value) {
      event.preventDefault();
      event.stopPropagation();
      clear();
    } else if (
      (event.key === "ArrowDown" || event.key === "ArrowUp") &&
      results.length > 0
    ) {
      event.preventDefault();
      const delta = event.key === "ArrowDown" ? 1 : -1;
      activeIndex =
        activeIndex < 0
          ? delta > 0
            ? 0
            : results.length - 1
          : (activeIndex + delta + results.length) % results.length;
      count.textContent = formatFindStatus(
        input.value,
        activeIndex,
        results.length,
      );
      renderList();
      opts.onFocusResult(results[activeIndex], activeIndex);
    }
  });

  return {
    el: root,
    input,
    setData(nextNodes, nextLinks) {
      nodes = nextNodes;
      links = nextLinks;
      if (input.value.trim()) runSearch(false);
    },
    setDisabled(disabled) {
      input.disabled = disabled;
      clearButton.disabled = disabled;
      root.dataset.disabled = String(disabled);
    },
    clear,
    focus() {
      input.focus();
      input.select();
    },
  };
}
