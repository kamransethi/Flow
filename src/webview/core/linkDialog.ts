/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * @file linkDialog.ts - Link insertion/editing dialog UI
 * @description Modal dialog for inserting and editing hyperlinks.
 * The URL field is the shared combobox (uiDomCombobox.ts); its suggestion
 * sources (headings, files, a note's headings) live in linkAutocomplete.ts.
 *
 * ## The "actual path" concept
 *
 * In File/Heading mode, the URL input shows a human-friendly label (a
 * filename, or a heading's text) while the real value to save (a relative
 * path, or a `#slug`) is tracked separately via linkAutocomplete's
 * `actualLinkPath`. In URL mode there is no such distinction — what the user
 * types IS the value to save. `resolveUrl()` below is the single place that
 * decides which of the two to trust, keyed strictly off the current mode, so
 * a stale `actualLinkPath` left over from opening the dialog on an existing
 * link can never shadow a manually-edited URL (see regression test
 * "saves an edited URL on an existing link").
 */
import { getMarkRange, Editor } from "@tiptap/core";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import {
  FILE_LINK_GROUP_LABELS,
  LINKED_MARKER_LABEL,
  LINKED_MARKER_TEXT,
} from "../../shared/payloads/fileLinkPayloads";
import { TextSelection } from "@tiptap/pm/state";
import type { ResolvedPos } from "@tiptap/pm/model";
import { formatFileLinkLabel } from "../utils/fileLinks";
import { getVscodeApi } from "../utils/vscodeApi";
import { extractExplorerDropPaths } from "../utils/explorerDrag";
import { nextDropRequestId } from "./fileRequestIds";
import {
  type LinkMode,
  type HeadingResult,
  type FileResult,
  documentHeadings,
  requestFileHeadings,
  resolveFileHeadings,
  searchWorkspaceFiles,
  getActualLinkPath,
  setActualLinkPath,
  setSelectedFilePath,
  getSelectedFilePath,
  resetAutocompleteState,
} from "./linkAutocomplete";
import {
  createCombobox,
  type ComboboxHandle,
  type ComboboxOption,
} from "./uiDomCombobox";
import { DialogSystem } from "./dialogSystem";
import type { DialogFormContext, DialogFormHandle } from "./dialogForm";
import { createButton } from "./uiDomButtons";
import { createField } from "./uiDomFields";
import { adoptControlId } from "./dialogFieldIds";

// ── Types ───────────────────────────────────────────────────────────

type Range = { from: number; to: number };
type ParentContext = { parentStart: number; parentText: string };

/**
 * Everything scoped to a single open link dialog. A fresh instance is
 * created on every `showLinkDialog()` call; there is at most one live
 * session at a time (opening a second dialog first closes the current one).
 */
class LinkDialogSession {
  handle: DialogFormHandle | null = null;
  mode: LinkMode = "url";
  workingRange: Range;
  messageListener: ((e: MessageEvent) => void) | null = null;
  urlInput: HTMLInputElement | null = null;
  textInput: HTMLInputElement | null = null;
  /** The URL field's suggestions; created in showLinkDialog(). */
  combobox: ComboboxHandle | null = null;
  /** Whether closing should restore the pre-dialog selection (false once a save/remove has run). */
  shouldRestoreSelectionOnHide = true;

  constructor(
    readonly editor: Editor,
    workingRange: Range,
    readonly initialLinkRange: Range | null,
    readonly previousSelection: Range,
  ) {
    this.workingRange = workingRange;
  }

  /**
   * The URL that should be saved. Strictly mode-gated: `actualLinkPath` is
   * only meaningful in File/Heading mode (it holds the resolved path/slug
   * behind a friendly display label). In URL mode the input's raw text is
   * always authoritative, so a leftover `actualLinkPath` from opening the
   * dialog on an existing link can never override a manual edit.
   */
  resolveUrl(): string {
    const typed = this.urlInput?.value.trim() ?? "";
    if (this.mode === "url") return typed;
    return getActualLinkPath() || typed;
  }

  resolveText(): string {
    const typed = this.textInput?.value ?? "";
    if (typed) return typed;
    if (this.mode === "file" && this.urlInput?.value) {
      return formatFileLinkLabel(this.urlInput.value);
    }
    return "";
  }
}

let session: LinkDialogSession | null = null;

// ── Link range helpers ──────────────────────────────────────────────

const getParentContext = (
  range: Range | null,
  doc: { resolve: (pos: number) => ResolvedPos },
): ParentContext | null => {
  if (!range) return null;
  if (typeof doc?.resolve !== "function") return null;
  const $from = doc.resolve(range.from);
  const $to = doc.resolve(Math.max(range.to - 1, range.from));
  if ($from.depth !== $to.depth || $from.parent !== $to.parent) return null;
  const parentStart = $from.start($from.depth);
  const parentText = $from.parent.textContent;
  return { parentStart, parentText };
};

const findNearestTextRange = (
  text: string,
  range: Range,
  doc: { resolve: (pos: number) => ResolvedPos },
): Range | null => {
  if (!text) return null;
  const context = getParentContext(range, doc);
  if (!context) return null;

  const { parentStart, parentText } = context;
  const matches: Range[] = [];
  let index = parentText.indexOf(text);

  while (index !== -1) {
    matches.push({
      from: parentStart + index,
      to: parentStart + index + text.length,
    });
    index = parentText.indexOf(text, index + text.length);
  }

  if (!matches.length) return null;

  const distance = (candidate: Range) =>
    Math.abs(candidate.from - range.from) + Math.abs(candidate.to - range.to);

  return matches.sort((a, b) => distance(a) - distance(b))[0] || null;
};

/** Apply `url`/`text` to the document, replacing/creating the link mark over the best-matching range. */
function applyLinkAtRange(
  active: LinkDialogSession,
  url: string,
  text: string,
) {
  const { editor } = active;
  const { state: editorState } = editor;
  const { doc, schema } = editorState;
  const linkType = schema.marks.link;
  if (!linkType) return;

  const baseRange: Range = active.workingRange;
  const trimmedText = text.trim();
  const hasText = Boolean(trimmedText);

  let targetRange: Range = baseRange;
  let shouldReplaceText = false;

  if (hasText) {
    const nearest = findNearestTextRange(trimmedText, baseRange, doc);
    if (nearest) {
      targetRange = nearest;
    } else {
      shouldReplaceText = true;
    }
  }

  if (targetRange.from === targetRange.to && !hasText) {
    return;
  }

  const tr = editorState.tr;

  const clearFrom = active.initialLinkRange
    ? Math.min(active.initialLinkRange.from, targetRange.from)
    : targetRange.from;
  const clearTo = active.initialLinkRange
    ? Math.max(active.initialLinkRange.to, targetRange.to)
    : targetRange.to;

  tr.removeMark(clearFrom, clearTo, linkType);

  let finalTo = targetRange.to;
  if (hasText && shouldReplaceText) {
    tr.insertText(trimmedText, targetRange.from, targetRange.to);
    finalTo = targetRange.from + trimmedText.length;
  } else if (hasText) {
    finalTo = targetRange.to;
  }

  tr.addMark(targetRange.from, finalTo, linkType.create({ href: url }));
  tr.setSelection(TextSelection.create(tr.doc, targetRange.from, finalTo));

  active.workingRange = { from: targetRange.from, to: finalTo };

  editor.view.dispatch(tr);
  editor.view.focus();
}

/** Remove the link mark covering the session's working/initial range. */
function removeLinkAtRange(active: LinkDialogSession) {
  const { state: es } = active.editor;
  const lt = es.schema.marks.link;
  if (!lt) return;

  const baseRange = active.workingRange || active.initialLinkRange;
  if (!baseRange) return;

  const clearFrom = active.initialLinkRange
    ? Math.min(active.initialLinkRange.from, baseRange.from)
    : baseRange.from;
  const clearTo = active.initialLinkRange
    ? Math.max(active.initialLinkRange.to, baseRange.to)
    : baseRange.to;

  active.editor.view.dispatch(es.tr.removeMark(clearFrom, clearTo, lt));
}

function focusEditor(editor: Editor | null) {
  try {
    const chain = editor?.chain?.();
    const maybeFocused =
      typeof chain?.focus === "function" ? chain.focus() : chain;
    if (typeof maybeFocused?.run === "function") {
      maybeFocused.run();
    }
  } catch (error) {
    console.warn(
      "[Flow] Failed to restore focus to editor after link dialog",
      error,
    );
  }
}

const setSelectionHighlight = (editor: Editor, range: Range) => {
  try {
    editor.commands.setTextSelection({ from: range.from, to: range.to });
  } catch (error) {
    console.warn(
      "[Flow] Failed to set selection highlight for link dialog",
      error,
    );
  }
};

// ── Mode management ─────────────────────────────────────────────────

function updateMode(active: LinkDialogSession, mode: LinkMode): void {
  const urlInput = active.urlInput;
  if (!urlInput) return;

  active.mode = mode;

  const urlLabelText = active.handle?.dialog.querySelector(
    "#link-url-label",
  ) as HTMLElement | null;

  switch (mode) {
    case "url":
      urlInput.placeholder = "https://example.com";
      if (urlLabelText) urlLabelText.textContent = "URL";
      break;
    case "file":
      urlInput.placeholder = "Search files or drag from Explorer...";
      if (urlLabelText) urlLabelText.textContent = "File";
      break;
    case "headings":
      urlInput.placeholder = "Select a heading from the list below";
      if (urlLabelText) urlLabelText.textContent = "Heading";
      break;
  }

  const browseBtn = active.handle?.dialog.querySelector(
    "#link-browse-local-btn",
  ) as HTMLElement | null;
  if (browseBtn) {
    browseBtn.hidden = mode !== "file";
  }

  urlInput.value = "";
  setActualLinkPath(null);
  setSelectedFilePath(null);
  active.combobox?.close();
  active.combobox?.setValue("", "");
}

// ── Dialog construction helpers ─────────────────────────────────────

/** The Heading / File / URL switch. Radios stay native so arrow-key navigation works. */
function buildModeGroup(): HTMLElement {
  const group = document.createElement("div");
  group.className = "link-dialog-mode-group";
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-label", "Link type");
  const options: Array<[LinkMode, string]> = [
    ["headings", "Heading"],
    ["file", "File"],
    ["url", "URL"],
  ];
  for (const [value, text] of options) {
    const label = document.createElement("label");
    label.className = "link-dialog-mode-option";
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "link-mode";
    input.value = value;
    input.id = `link-mode-${value}`;
    input.checked = value === "url";
    const span = document.createElement("span");
    span.textContent = text;
    label.append(input, span);
    group.appendChild(label);
  }
  return createField({ label: "Type", control: group });
}

// ── Show / hide ─────────────────────────────────────────────────────

export function showLinkDialog(editor: Editor): void {
  // Close any previously open instance first
  if (session) {
    hideLinkDialog();
  }

  const { state: editorState } = editor;
  const { selection, doc, schema } = editorState;
  const previousSelection: Range = { from: selection.from, to: selection.to };
  const linkType = schema.marks.link;
  const linkMark = editor.getAttributes("link");
  const currentUrl = linkMark.href || "";

  const linkRange = getMarkRange(selection.$from, linkType, linkMark);
  const workingRange: Range = linkRange
    ? { from: linkRange.from, to: linkRange.to }
    : { from: selection.from, to: selection.to };
  const initialLinkRange: Range | null = linkRange
    ? { from: linkRange.from, to: linkRange.to }
    : null;
  const selectedText = doc.textBetween(workingRange.from, workingRange.to, " ");

  const active = new LinkDialogSession(
    editor,
    workingRange,
    initialLinkRange,
    previousSelection,
  );
  session = active;

  setSelectionHighlight(editor, workingRange);

  const bodyContent = document.createElement("div");
  bodyContent.appendChild(buildModeGroup());

  const handle = DialogSystem.openForm({
    title: currentUrl ? "Edit link" : "Insert link",
    primary: currentUrl ? "Update link" : "Insert link",
    body: bodyContent,
    fields: [
      {
        name: "url",
        label: "URL",
        value: currentUrl || "",
        placeholder: "https://example.com",
        hint: "The web address or file path",
      },
      {
        name: "text",
        label: "Link text",
        value: selectedText || "",
        placeholder: "Text to display",
      },
    ],
    validate: () =>
      active.resolveUrl() ? null : { url: "Enter a URL or choose a file" },
    onSubmit: () => {
      const url = active.resolveUrl();
      if (!url) throw new Error("Enter a URL or choose a file");
      active.shouldRestoreSelectionOnHide = false;
      applyLinkAtRange(active, url, active.resolveText());
    },
    ...(currentUrl
      ? {
          destructive: {
            label: "Remove link",
            icon: "link-break",
            onClick: (ctx: DialogFormContext) => {
              removeLinkAtRange(active);
              active.shouldRestoreSelectionOnHide = false;
              ctx.close(null);
            },
          },
        }
      : {}),
  });
  active.handle = handle;
  void handle.result.then(() => {
    if (session === active) hideLinkDialog();
  });

  const dialogEl = handle.dialog;
  const form = dialogEl.querySelector("form") as HTMLFormElement;
  const controls = dialogEl.querySelectorAll<HTMLInputElement>(
    ".ui-field-control > input",
  );
  const urlInput = adoptControlId(controls[0], "link-url-input");
  const textInput = adoptControlId(controls[1], "link-text-input");
  urlInput
    .closest(".ui-field")
    ?.querySelector("label")
    ?.setAttribute("id", "link-url-label");
  const footerButtons = dialogEl.querySelectorAll<HTMLButtonElement>(
    ".ui-dialog-footer button",
  );
  footerButtons.forEach((btn) => {
    const label = btn.textContent;
    if (btn.type === "submit") btn.id = "link-ok-btn";
    else if (label === "Cancel") btn.id = "link-cancel-btn";
  });
  active.urlInput = urlInput;
  active.textInput = textInput;

  /** Programmatic value writes fire no events; the form revalidates on `change`. */
  const syncForm = () =>
    urlInput.dispatchEvent(new Event("change", { bubbles: true }));

  // ── Suggestions (shared combobox on the URL field) ────────────────
  /** In File mode, after a note is picked its headings are offered. */
  let fileStage: "files" | "fileHeadings" = "files";
  let pickedFile: FileResult | null = null;
  const picks = new Map<
    string,
    | { kind: "file"; file: FileResult }
    | { kind: "heading"; heading: HeadingResult }
    | { kind: "fileHeading"; heading: HeadingResult }
    | { kind: "fileOnly" }
  >();

  const truncate = (text: string, max: number) =>
    text.length > max ? `${text.substring(0, max)}...` : text;
  const dirname = (relPath: string) => {
    const idx = relPath.lastIndexOf("/");
    return idx > 0 ? relPath.slice(0, idx) : "";
  };

  const headingOption = (
    heading: HeadingResult,
    kind: "heading" | "fileHeading",
  ): ComboboxOption => {
    const value = `${kind}:${heading.slug}`;
    picks.set(value, { kind, heading });
    return {
      value,
      label: truncate(heading.text, 60),
      description: `H${heading.level}`,
    };
  };

  const loadTargets = async (
    query: string,
  ): Promise<readonly ComboboxOption[]> => {
    picks.clear();
    if (active.mode === "headings") {
      return documentHeadings(editor, query).map((h) =>
        headingOption(h, "heading"),
      );
    }
    if (active.mode !== "file") return [];
    if (fileStage === "fileHeadings" && pickedFile) {
      const headings = await requestFileHeadings(pickedFile.path);
      if (headings.length === 0) {
        fileStage = "files";
        queueMicrotask(() => combobox.close());
        return [];
      }
      picks.set("fileOnly", { kind: "fileOnly" });
      return [
        { value: "fileOnly", label: "Link to file only (no heading)" },
        ...headings.map((h) => headingOption(h, "fileHeading")),
      ];
    }
    const files = await searchWorkspaceFiles(query);
    return files.map((file) => {
      const value = `file:${file.path}`;
      picks.set(value, { kind: "file", file });
      return {
        value,
        label: file.filename,
        description: dirname(file.path),
        group: file.group && FILE_LINK_GROUP_LABELS[file.group],
        ...(file.linked
          ? { badge: LINKED_MARKER_TEXT, badgeLabel: LINKED_MARKER_LABEL }
          : {}),
      };
    });
  };

  const normalizeFilePath = (raw: string) => {
    const normalized = raw.replace(/\\/g, "/");
    return normalized.startsWith("./") ||
      normalized.startsWith("../") ||
      normalized.startsWith("/") ||
      /^[A-Za-z]:/.test(normalized)
      ? normalized
      : `./${normalized}`;
  };

  /** Remember a picked or dropped file in the picker's Recent group (spec 173). */
  const recordFilePick = (path: string) =>
    postTypedMessage(MessageType.RECORD_FILE_LINK_PICK, { path });

  /** A file was picked, browsed to or dropped: link it, then offer its headings. */
  function selectFile(file: FileResult, suggestedText?: string): void {
    const normalizedPath = normalizeFilePath(file.path);
    setActualLinkPath(normalizedPath);
    setSelectedFilePath(normalizedPath);
    combobox.setValue(`file:${file.path}`, file.filename);
    if (suggestedText !== undefined) {
      textInput.value = suggestedText || formatFileLinkLabel(file.filename);
    } else if (!textInput.value.trim()) {
      textInput.value = formatFileLinkLabel(file.filename);
    }
    syncForm();
    if (file.filename.toLowerCase().endsWith(".md")) {
      pickedFile = file;
      fileStage = "fileHeadings";
      combobox.open();
    } else {
      urlInput.focus();
    }
  }

  function onPick(value: string): void {
    const pick = picks.get(value);
    if (!pick) return;
    if (pick.kind === "file") {
      recordFilePick(pick.file.path);
      selectFile(pick.file);
      return;
    }
    if (pick.kind === "heading") {
      setActualLinkPath(`#${pick.heading.slug}`);
      combobox.setValue(value, truncate(pick.heading.text, 50));
      if (!textInput.value) textInput.value = pick.heading.text;
    } else {
      // A note's heading, or the note itself: the field keeps the file name.
      const file = pickedFile;
      fileStage = "files";
      if (file) combobox.setValue(`file:${file.path}`, file.filename);
      if (pick.kind === "fileHeading") {
        const filePath = getSelectedFilePath();
        if (filePath) setActualLinkPath(`${filePath}#${pick.heading.slug}`);
        if (file && textInput.value === formatFileLinkLabel(file.filename)) {
          textInput.value = pick.heading.text;
        }
      }
    }
    syncForm();
    urlInput.focus();
  }

  const combobox = createCombobox({
    input: urlInput,
    allowFreeText: true,
    isActive: () => active.mode !== "url",
    loadOptions: loadTargets,
    loadingText: "Searching…",
    emptyText: () =>
      active.mode === "headings"
        ? "No headings in this document"
        : "No files found",
    onChange: (value, option) => {
      if (option) onPick(value);
    },
  });
  active.combobox = combobox;

  const browseBtn = createButton({
    label: "Browse files",
    variant: "secondary",
    size: "sm",
    iconStart: "folder",
    onClick: () => {
      getVscodeApi()?.postMessage({ type: MessageType.BROWSE_LOCAL_FILE });
    },
  });
  browseBtn.id = "link-browse-local-btn";
  browseBtn.hidden = true;
  urlInput.closest(".ui-field-control")?.appendChild(browseBtn);

  // File mode also takes a file dragged from the VS Code Explorer.
  let dropRequestId = 0;
  const dropTarget = urlInput.closest<HTMLElement>(".ui-field") ?? urlInput;
  dropTarget.addEventListener("dragover", (e) => {
    if (active.mode === "file") e.preventDefault();
  });
  dropTarget.addEventListener("drop", (e) => {
    if (active.mode !== "file") return;
    e.preventDefault();
    const first = extractExplorerDropPaths(e.dataTransfer)[0];
    if (!first) return;
    dropRequestId = nextDropRequestId();
    postTypedMessage(MessageType.RESOLVE_DROPPED_FILE, {
      sourcePath: first.sourcePath,
      fileName: first.fileName,
      requestId: dropRequestId,
    });
  });

  // ── Mode radio buttons ────────────────────────────────────────────
  const modeUrl = bodyContent.querySelector(
    "#link-mode-url",
  ) as HTMLInputElement;
  const modeFile = bodyContent.querySelector(
    "#link-mode-file",
  ) as HTMLInputElement;
  const modeHeadings = bodyContent.querySelector(
    "#link-mode-headings",
  ) as HTMLInputElement;

  const switchMode = (mode: LinkMode) => {
    fileStage = "files";
    pickedFile = null;
    updateMode(active, mode);
    syncForm();
    if (mode === "file") combobox.open();
  };
  modeUrl.addEventListener("change", () => {
    if (modeUrl.checked) switchMode("url");
  });
  modeFile.addEventListener("change", () => {
    if (modeFile.checked) switchMode("file");
  });
  modeHeadings.addEventListener("change", () => {
    if (modeHeadings.checked) switchMode("headings");
  });

  // ── URL input handlers ────────────────────────────────────────────
  urlInput.addEventListener("focus", () => {
    if (active.mode !== "url") combobox.open();
  });

  urlInput.addEventListener("input", () => {
    if (active.mode === "url") {
      // URL mode: any manual edit invalidates a previously-resolved
      // file/heading path so resolveUrl() falls back to the typed text.
      setActualLinkPath(null);
    } else if (active.mode === "file") {
      fileStage = "files";
    }
  });

  urlInput.addEventListener("keydown", (e) => {
    // The combobox took Enter to pick a suggestion.
    if (e.defaultPrevented) return;
    if (e.key === "Enter") {
      e.preventDefault();
      form.requestSubmit();
    }
  });

  textInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      form.requestSubmit();
    }
  });

  // ── Message listener (registered once per open, removed on close) ─
  const messageListener = (event: MessageEvent) => {
    const message = event.data;
    if (session !== active || active.mode !== "file") return;
    if (message.type === MessageType.LOCAL_FILE_SELECTED) {
      selectFile(
        { filename: message.filename, path: message.path },
        message.suggestedText ?? "",
      );
    } else if (
      message.type === MessageType.DROPPED_FILE_RESOLVED &&
      message.requestId === dropRequestId
    ) {
      recordFilePick(message.path);
      selectFile(
        { filename: message.filename, path: message.path },
        message.suggestedText ?? "",
      );
    }
  };
  active.messageListener = messageListener;
  window.addEventListener("message", messageListener);

  // ── Populate fields ───────────────────────────────────────────────
  textInput.value = selectedText || "";
  urlInput.value = currentUrl || "";
  setActualLinkPath(currentUrl || null);

  modeUrl.checked = true;
  modeFile.checked = false;
  modeHeadings.checked = false;
  updateMode(active, "url");

  if (currentUrl) {
    urlInput.value = currentUrl;
    setActualLinkPath(currentUrl);
  }

  syncForm();

  editor.setEditable(false);

  requestAnimationFrame(() => {
    if (!currentUrl && !selectedText) {
      textInput.focus();
    } else {
      urlInput.select();
      urlInput.focus();
    }
  });
}

export function hideLinkDialog(): void {
  const active = session;
  if (!active) return;

  resetAutocompleteState();

  if (active.messageListener) {
    window.removeEventListener("message", active.messageListener);
  }

  active.handle?.close();
  active.combobox?.destroy();
  session = null;

  active.editor.setEditable(true);

  if (active.shouldRestoreSelectionOnHide) {
    try {
      active.editor.commands.setTextSelection({
        from: active.previousSelection.from,
        to: active.previousSelection.to,
      });
    } catch (error) {
      console.warn(
        "[Flow] Failed to restore selection after link dialog",
        error,
      );
    }
  }

  focusEditor(active.editor);
}

export function isLinkDialogVisible(): boolean {
  return session !== null;
}

// ── External result handlers ────────────────────────────────────────

/** FILE_HEADINGS_RESULT (routed by core/messageHandler.ts). */
export function handleFileHeadingsResult(
  headings: HeadingResult[],
  requestId: number,
): void {
  resolveFileHeadings(headings, requestId);
}
