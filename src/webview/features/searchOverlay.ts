/**
 * Find bar — the one search UI over the editor.
 *
 * The official FindAndReplace extension owns matching, decorations, and
 * replacement. This module owns the keyboard-driven bar: query input, case /
 * whole word / regex toggles, match counter, previous / next, a collapsible
 * replace row, and an expandable results list that replaces the old
 * navigation-pane Search tab.
 */

import type { Editor } from "@tiptap/core";
import {
  createButton,
  createIcon,
  createIconButton,
} from "../core/uiDomButtons";
import { createInput } from "../core/uiDomFields";
import { createList, createListRow } from "../core/uiDomList";
import { isMac } from "../utils/platform";

/** The list keeps the DOM small on huge documents; the counter still shows the true total. */
const MAX_LISTED_RESULTS = 200;
const SNIPPET_CONTEXT = 30;

interface FindBarRefs {
  root: HTMLElement;
  search: HTMLInputElement;
  replace: HTMLInputElement;
  counter: HTMLElement;
  replaceToggle: HTMLButtonElement;
  replaceRow: HTMLElement;
  caseButton: HTMLButtonElement;
  wordButton: HTMLButtonElement;
  regexButton: HTMLButtonElement;
  resultsToggle: HTMLButtonElement;
  results: HTMLElement;
  empty: HTMLElement;
  emptyTitle: HTMLElement;
}

/**
 * Replace shortcut, matching VS Code: ⌥⌘F on macOS, Ctrl+H on Windows and
 * Linux. macOS reports ⌥F as "ƒ", so the physical key is checked there.
 */
export function isReplaceShortcut(
  event: KeyboardEvent,
  mac: boolean = isMac,
): boolean {
  if (event.shiftKey) return false;
  if (mac) {
    return (
      event.metaKey &&
      event.altKey &&
      !event.ctrlKey &&
      (event.code === "KeyF" || event.key.toLowerCase() === "f")
    );
  }
  return (
    event.ctrlKey &&
    !event.altKey &&
    !event.metaKey &&
    event.key.toLowerCase() === "h"
  );
}

let bar: FindBarRefs | null = null;
let activeEditor: Editor | null = null;
let visible = false;

function setPressed(button: HTMLButtonElement, pressed: boolean): void {
  button.setAttribute("aria-pressed", String(pressed));
  button.classList.toggle("ui-icon-button-pressed", pressed);
}

function findStorage(editor: Editor) {
  return editor.storage.findAndReplace;
}

/**
 * FindAndReplace's own `tr.scrollIntoView()` relies on ProseMirror's
 * ancestor-walking scroll logic, which does not reliably reach this
 * webview's document-level scroll (see searchOverlayToggle.test.ts for the
 * regression). Scroll the current match ourselves via the native DOM API,
 * which handles this layout correctly.
 */
function scrollCurrentMatchIntoView(): void {
  document
    .querySelector(".find-and-replace-result-current")
    ?.scrollIntoView({ block: "center" });
}

function snippetFor(editor: Editor, from: number, to: number): Node {
  const doc = editor.state.doc;
  const start = Math.max(0, from - SNIPPET_CONTEXT);
  const end = Math.min(doc.content.size, to + SNIPPET_CONTEXT);
  const before = doc.textBetween(start, from, " ");
  const match = doc.textBetween(from, to, " ");
  const after = doc.textBetween(to, end, " ");
  const fragment = document.createDocumentFragment();
  const mark = document.createElement("mark");
  mark.className = "ui-find-bar-match";
  mark.textContent = match;
  fragment.append(
    `${start > 0 ? "\u2026" : ""}${before}`,
    mark,
    `${after}${end < doc.content.size ? "\u2026" : ""}`,
  );
  return fragment;
}

/** Steps along the shorter way round: the extension only exposes next/previous. */
function goToResult(editor: Editor, index: number): void {
  const { currentIndex, results } = findStorage(editor);
  const total = results.length;
  if (total === 0) return;
  const forward = (index - (currentIndex ?? -1) + total) % total;
  if (forward <= total - forward) {
    for (let i = 0; i < forward; i += 1) editor.commands.goToNextResult();
  } else {
    for (let i = 0; i < total - forward; i += 1) {
      editor.commands.goToPreviousResult();
    }
  }
  syncBar(editor);
  scrollCurrentMatchIntoView();
}

function renderResults(editor: Editor, refs: FindBarRefs): void {
  const expanded = refs.resultsToggle.getAttribute("aria-expanded") === "true";
  refs.results.hidden = !expanded;
  refs.results.replaceChildren();
  if (!expanded) return;

  const { results, currentIndex } = findStorage(editor);
  if (results.length === 0) return;
  const list = createList("Search results");
  results.slice(0, MAX_LISTED_RESULTS).forEach((result, index) => {
    list.appendChild(
      createListRow({
        primary: snippetFor(editor, result.from, result.to),
        selected: index === currentIndex,
        onSelect: () => goToResult(editor, index),
      }),
    );
  });
  refs.results.appendChild(list);
  if (results.length > MAX_LISTED_RESULTS) {
    const note = document.createElement("div");
    note.className = "ui-find-bar-note";
    note.textContent = `Showing the first ${MAX_LISTED_RESULTS} of ${results.length} results.`;
    refs.results.appendChild(note);
  }
  refs.results
    .querySelector('[aria-current="true"]')
    ?.scrollIntoView?.({ block: "nearest" });
}

function syncBar(editor: Editor): void {
  if (!bar) return;
  const storage = findStorage(editor);
  const { results, currentIndex, searchTerm } = storage;
  bar.counter.textContent =
    results.length > 0
      ? `${(currentIndex ?? 0) + 1} of ${results.length}`
      : searchTerm
        ? "No results"
        : "";
  const noMatches = searchTerm.trim() !== "" && results.length === 0;
  bar.empty.hidden = !noMatches;
  if (noMatches) {
    bar.emptyTitle.textContent = `No matches for \u201c${searchTerm}\u201d`;
  }
  setPressed(bar.caseButton, storage.caseSensitive);
  setPressed(bar.regexButton, storage.useRegex);
  setPressed(bar.wordButton, storage.wholeWord && !storage.useRegex);
  bar.wordButton.disabled = storage.useRegex;
  bar.wordButton.title = storage.useRegex
    ? "Whole word is ignored in regular expression mode"
    : "Match whole word";
  renderResults(editor, bar);
}

function setReplaceOpen(refs: FindBarRefs, open: boolean): void {
  refs.replaceRow.hidden = !open;
  refs.replaceToggle.setAttribute("aria-expanded", String(open));
  refs.replaceToggle.replaceChildren(
    createIcon(open ? "chevron-down" : "chevron-right", 14),
  );
}

function setResultsOpen(
  editor: Editor,
  refs: FindBarRefs,
  open: boolean,
): void {
  refs.resultsToggle.setAttribute("aria-expanded", String(open));
  setPressed(refs.resultsToggle, open);
  renderResults(editor, refs);
}

function step(editor: Editor, direction: "next" | "previous"): void {
  if (direction === "next") editor.commands.goToNextResult();
  else editor.commands.goToPreviousResult();
  syncBar(editor);
  scrollCurrentMatchIntoView();
}

function toggleButton(
  action: string,
  icon: string,
  label: string,
): HTMLButtonElement {
  const button = createIconButton({ icon, label, size: "sm", pressed: false });
  button.dataset.action = action;
  return button;
}

function actionButton(
  action: string,
  icon: string,
  label: string,
): HTMLButtonElement {
  const button = createIconButton({ icon, label, size: "sm" });
  button.dataset.action = action;
  return button;
}

function createBar(editor: Editor): FindBarRefs {
  const root = document.createElement("div");
  root.className = "ui-find-bar";
  root.setAttribute("role", "search");
  root.setAttribute("aria-label", "Find in document");

  const search = createInput({
    size: "sm",
    placeholder: "Find",
    ariaLabel: "Find",
    autocomplete: "off",
    className: "ui-find-bar-input",
  });
  search.dataset.role = "search";
  search.spellcheck = false;

  const replace = createInput({
    size: "sm",
    placeholder: "Replace",
    ariaLabel: "Replace",
    autocomplete: "off",
    className: "ui-find-bar-input",
  });
  replace.dataset.role = "replace";
  replace.spellcheck = false;

  const replaceToggle = actionButton(
    "toggleReplace",
    "chevron-right",
    "Show replace",
  );
  replaceToggle.setAttribute("aria-expanded", "false");
  const caseButton = toggleButton("case", "case-sensitive", "Match case");
  const wordButton = toggleButton("word", "whole-word", "Match whole word");
  const regexButton = toggleButton("regex", "regex", "Use regular expression");
  const resultsToggle = actionButton(
    "toggleResults",
    "list-flat",
    "Show all results",
  );
  resultsToggle.setAttribute("aria-expanded", "false");

  const counter = document.createElement("span");
  counter.className = "ui-find-bar-counter";
  counter.setAttribute("aria-live", "polite");

  const queryRow = document.createElement("div");
  queryRow.className = "ui-find-bar-row";
  queryRow.append(
    replaceToggle,
    search,
    caseButton,
    wordButton,
    regexButton,
    counter,
    actionButton("prev", "arrow-up", "Previous match (Shift+Enter)"),
    actionButton("next", "arrow-down", "Next match (Enter)"),
    resultsToggle,
    actionButton("close", "close", "Close (Escape)"),
  );

  const replaceRow = document.createElement("div");
  replaceRow.className = "ui-find-bar-row ui-find-bar-replace";
  replaceRow.hidden = true;
  const replaceOne = createButton({
    label: "Replace",
    variant: "secondary",
    size: "sm",
  });
  replaceOne.dataset.action = "replace";
  replaceOne.title = "Replace current match (Enter)";
  const replaceAll = createButton({
    label: "Replace all",
    variant: "secondary",
    size: "sm",
  });
  replaceAll.dataset.action = "replaceAll";
  replaceRow.append(replace, replaceOne, replaceAll);

  const results = document.createElement("div");
  results.className = "ui-find-bar-results";
  results.hidden = true;

  const empty = document.createElement("div");
  empty.className = "ui-find-bar-empty";
  empty.hidden = true;
  empty.setAttribute("role", "status");
  empty.setAttribute("aria-live", "polite");
  const emptyTitle = document.createElement("b");
  const emptyHint = document.createElement("span");
  emptyHint.textContent =
    "Check the spelling or turn off match options to search without case sensitivity.";
  const clearSearch = createButton({
    label: "Clear search",
    variant: "secondary",
    size: "sm",
  });
  clearSearch.dataset.action = "clearSearch";
  empty.append(emptyTitle, emptyHint, clearSearch);

  root.append(queryRow, replaceRow, empty, results);
  const refs: FindBarRefs = {
    root,
    search,
    replace,
    counter,
    replaceToggle,
    replaceRow,
    caseButton,
    wordButton,
    regexButton,
    resultsToggle,
    results,
    empty,
    emptyTitle,
  };

  search.addEventListener("input", () => {
    editor.commands.setSearchTerm(search.value);
    syncBar(editor);
    scrollCurrentMatchIntoView();
  });
  replace.addEventListener("input", () =>
    editor.commands.setReplaceTerm(replace.value),
  );

  search.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    step(editor, event.shiftKey ? "previous" : "next");
  });
  replace.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    editor.commands.replace();
    syncBar(editor);
    scrollCurrentMatchIntoView();
  });

  root.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      hideSearchOverlay();
      return;
    }
    const mod = event.metaKey || event.ctrlKey;
    if (isReplaceShortcut(event)) {
      event.preventDefault();
      event.stopPropagation();
      setReplaceOpen(refs, true);
      replace.focus();
    } else if (mod && !event.altKey && event.key.toLowerCase() === "f") {
      event.preventDefault();
      search.focus();
      search.select();
    }
  });

  root.addEventListener("click", (event) => {
    const action = (event.target as HTMLElement)
      .closest("[data-action]")
      ?.getAttribute("data-action");
    switch (action) {
      case "prev":
        step(editor, "previous");
        return;
      case "next":
        step(editor, "next");
        return;
      case "regex":
        editor.commands.setUseRegex(!findStorage(editor).useRegex);
        break;
      case "case":
        editor.commands.setCaseSensitive(!findStorage(editor).caseSensitive);
        break;
      case "word":
        editor.commands.setWholeWord(!findStorage(editor).wholeWord);
        break;
      case "replace":
        editor.commands.replace();
        break;
      case "replaceAll":
        editor.commands.replaceAll();
        break;
      case "clearSearch":
        if (bar) {
          bar.search.value = "";
          bar.search.focus();
        }
        editor.commands.setSearchTerm("");
        break;
      case "toggleReplace":
        setReplaceOpen(refs, refs.replaceRow.hidden);
        return;
      case "toggleResults":
        setResultsOpen(
          editor,
          refs,
          refs.resultsToggle.getAttribute("aria-expanded") !== "true",
        );
        return;
      case "close":
        hideSearchOverlay();
        return;
      default:
        return;
    }
    syncBar(editor);
    scrollCurrentMatchIntoView();
  });

  // Buttons and result rows must not pull focus out of the query input.
  root.addEventListener("mousedown", (event) => {
    if (!(event.target as HTMLElement).closest("input")) event.preventDefault();
  });
  return refs;
}

export function showSearchOverlay(
  editor: Editor,
  options: { replace?: boolean } = {},
): void {
  if (bar && (activeEditor !== editor || !bar.root.isConnected)) {
    bar.root.remove();
    bar = null;
  }
  activeEditor = editor;
  if (!bar) {
    bar = createBar(editor);
    document.body.appendChild(bar.root);
  }
  bar.root.hidden = false;
  visible = true;

  const { from, to, empty } = editor.state.selection;
  if (empty) {
    bar.search.value = findStorage(editor).searchTerm;
  } else {
    bar.search.value = editor.state.doc.textBetween(from, to, " ");
    editor.commands.setSearchTerm(bar.search.value);
  }
  if (options.replace) setReplaceOpen(bar, true);
  syncBar(editor);
  bar.search.focus();
  bar.search.select();
}

/** Closes the bar, keeps the current match selected, and returns focus to the editor. */
export function hideSearchOverlay(): void {
  if (!bar || !activeEditor) return;
  const editor = activeEditor;
  const { results, currentIndex } = findStorage(editor);
  const current = currentIndex === null ? undefined : results[currentIndex];
  bar.root.hidden = true;
  visible = false;
  editor.commands.clearSearch();
  if (current) editor.commands.setTextSelection(current);
  editor.commands.focus();
}

export function isSearchOverlayVisible(): boolean {
  return visible;
}
