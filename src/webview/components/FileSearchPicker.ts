/**
 * Shared file-search picker: owns the `SEARCH_FILES` / `FILE_SEARCH_RESULTS`
 * round-trip, result rendering, keyboard navigation, and a VS Code
 * Explorer-only drag-and-drop target for the `/File Link` and `/Image`
 * slash-command popups (`CommandRegistry.ts`). The link dialog's File mode
 * uses the shared combobox instead (`core/linkDialog.ts`) and shares only
 * the request id sequences (`core/fileRequestIds.ts`).
 *
 * This component renders into a `resultsHost` element supplied by the
 * caller and does not position it; the caller keeps its own search
 * `<input>`, wiring `search()`/`handleKeyDown()` to that input's events.
 */
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import {
  FILE_LINK_GROUP_LABELS,
  LINKED_MARKER_LABEL,
  LINKED_MARKER_TEXT,
  type FileLinkCandidate,
  type FileLinkSearchMode,
} from "../../shared/payloads/fileLinkPayloads";
import {
  createBlockMenuGroupLabel,
  createBlockMenuRow,
} from "../core/uiDomBlockMenu";
import {
  nextDropRequestId,
  nextFileSearchRequestId,
} from "../core/fileRequestIds";
import {
  isVscodeExplorerDrag,
  extractExplorerDropPaths,
} from "../utils/explorerDrag";

export interface FileSearchPickerFile {
  filename: string;
  path: string;
}

export type FileSearchPickerVariant = "popup" | "dropdown";

export interface FileSearchPickerOptions {
  /** Element results (and the drop-target overlay) are rendered into. */
  resultsHost: HTMLElement;
  /** Sent with SEARCH_FILES; the host returns image files only for "image". */
  mode: FileLinkSearchMode;
  /** Controls which existing CSS vocabulary the rows use. */
  variant: FileSearchPickerVariant;
  onSelect: (file: FileSearchPickerFile) => void;
  /** Called after every render — e.g. to reposition an anchored dropdown. */
  onRendered?: () => void;
  /** Set false to disable the Explorer drop target. Default true. */
  enableExplorerDrop?: boolean;
  /**
   * Icon shown next to every row. "dropdown": markup (SVG or emoji), default
   * "📄". "popup": a codicon name, default "file".
   */
  icon?: string;
}

function getDirname(relPath: string): string {
  const idx = relPath.lastIndexOf("/");
  return idx > 0 ? relPath.slice(0, idx) : "";
}

export class FileSearchPicker {
  private readonly opts: FileSearchPickerOptions;
  private files: FileLinkCandidate[] = [];
  private selectedIndex = 0;
  private searchRequestId = 0;
  private dropRequestId = 0;
  private dragDepth = 0;
  private readonly messageListener: (event: MessageEvent) => void;

  constructor(options: FileSearchPickerOptions) {
    this.opts = options;

    this.messageListener = (event: MessageEvent) => {
      const msg = event.data as {
        type?: string;
        results?: FileLinkCandidate[];
        requestId?: number;
        filename?: string;
        path?: string;
      };
      if (
        msg.type === MessageType.FILE_SEARCH_RESULTS &&
        msg.requestId === this.searchRequestId
      ) {
        // Host results are already ranked and filtered for `mode`.
        this.renderResults(msg.results ?? []);
      } else if (
        msg.type === MessageType.DROPPED_FILE_RESOLVED &&
        msg.requestId === this.dropRequestId &&
        typeof msg.filename === "string" &&
        typeof msg.path === "string"
      ) {
        this.pick({ filename: msg.filename, path: msg.path });
      }
    };
    window.addEventListener("message", this.messageListener);

    if (this.opts.enableExplorerDrop !== false) {
      this.attachDropTarget();
    }
  }

  /** Send a SEARCH_FILES request for `query`, discarding stale in-flight responses. */
  search(query: string): void {
    this.searchRequestId = nextFileSearchRequestId();
    this.renderLoading();
    postTypedMessage(MessageType.SEARCH_FILES, {
      query: query.trim(),
      requestId: this.searchRequestId,
      mode: this.opts.mode,
    });
  }

  /** Record the pick in Recent (spec 173 R10), then hand it to the caller. */
  private pick(file: FileSearchPickerFile): void {
    postTypedMessage(MessageType.RECORD_FILE_LINK_PICK, { path: file.path });
    this.opts.onSelect({ filename: file.filename, path: file.path });
  }

  /** Handle a keydown on the caller's search input. Returns true if consumed. */
  handleKeyDown(e: KeyboardEvent): boolean {
    if (e.key === "ArrowDown") {
      this.selectedIndex = Math.min(
        this.selectedIndex + 1,
        this.files.length - 1,
      );
      this.updateSelection();
      return true;
    }
    if (e.key === "ArrowUp") {
      this.selectedIndex = Math.max(this.selectedIndex - 1, 0);
      this.updateSelection();
      return true;
    }
    if (e.key === "Enter") {
      const file = this.files[this.selectedIndex];
      if (file) this.pick(file);
      return true;
    }
    return false;
  }

  destroy(): void {
    window.removeEventListener("message", this.messageListener);
  }

  // ── Rendering ───────────────────────────────────────────────────────

  private classes() {
    return this.opts.variant === "dropdown"
      ? {
          empty: "link-dialog-autocomplete-empty",
          item: "link-dialog-autocomplete-item link-dialog-autocomplete-item-file",
          icon: "link-dialog-autocomplete-icon",
          content: "link-dialog-autocomplete-content",
          title: "link-dialog-autocomplete-filename",
          path: "link-dialog-autocomplete-item-path",
          selected: "link-dialog-autocomplete-item-highlighted",
          group: "link-dialog-autocomplete-group",
          linked: "link-dialog-autocomplete-linked",
        }
      : {
          empty: "ui-block-menu-empty-hint",
          item: "ui-block-menu-item",
          icon: "ui-block-menu-icon",
          content: "ui-block-menu-text",
          title: "ui-block-menu-label",
          path: "ui-block-menu-description",
          selected: "is-selected",
          group: "ui-block-menu-group",
          linked: "ui-block-menu-badge",
        };
  }

  private renderLoading(): void {
    const { resultsHost } = this.opts;
    const cls = this.classes();
    resultsHost.innerHTML = "";
    const loading = document.createElement("div");
    loading.className = cls.empty;
    loading.textContent = "Searching…";
    resultsHost.appendChild(loading);
    this.opts.onRendered?.();
  }

  /** Non-selectable header row for an empty-query proximity group. */
  private groupHeader(label: string): HTMLElement {
    if (this.opts.variant === "popup") return createBlockMenuGroupLabel(label);
    const header = document.createElement("div");
    header.className = this.classes().group;
    header.setAttribute("role", "presentation");
    header.textContent = label;
    return header;
  }

  private renderResults(files: FileLinkCandidate[]): void {
    this.files = files;
    this.selectedIndex = 0;
    const { resultsHost } = this.opts;
    const cls = this.classes();
    resultsHost.innerHTML = "";

    if (files.length === 0) {
      const empty = document.createElement("div");
      empty.className = cls.empty;
      empty.textContent =
        this.opts.mode === "image" ? "No images found" : "No files found";
      resultsHost.appendChild(empty);
      this.opts.onRendered?.();
      return;
    }

    let currentGroup: string | undefined;
    files.forEach((file, i) => {
      if (file.group && file.group !== currentGroup) {
        currentGroup = file.group;
        resultsHost.appendChild(
          this.groupHeader(FILE_LINK_GROUP_LABELS[file.group]),
        );
      }
      if (this.opts.variant === "popup") {
        const popupRow = createBlockMenuRow({
          label: file.filename,
          icon: this.opts.icon ?? "file",
          description: getDirname(file.path),
          ...(file.linked
            ? { badge: LINKED_MARKER_TEXT, badgeLabel: LINKED_MARKER_LABEL }
            : {}),
        });
        if (i === 0) popupRow.classList.add(cls.selected);
        popupRow.setAttribute("data-index", String(i));
        popupRow.addEventListener("mouseenter", () => {
          this.selectedIndex = i;
          this.updateSelection();
        });
        popupRow.addEventListener("click", () => this.pick(file));
        resultsHost.appendChild(popupRow);
        return;
      }

      const row = document.createElement("div");
      row.className = cls.item + (i === 0 ? ` ${cls.selected}` : "");
      row.setAttribute("role", "option");
      row.setAttribute("data-index", String(i));

      const icon = document.createElement("span");
      icon.className = cls.icon;
      icon.textContent = this.opts.icon ?? "📄";
      const content = document.createElement("span");
      content.className = cls.content;
      const title = document.createElement("span");
      title.className = cls.title;
      title.textContent = file.filename;
      content.appendChild(title);
      if (file.linked) {
        const badge = document.createElement("span");
        badge.className = cls.linked;
        badge.setAttribute("aria-label", LINKED_MARKER_LABEL);
        badge.textContent = LINKED_MARKER_TEXT;
        content.appendChild(badge);
      }
      const pathSpan = document.createElement("span");
      pathSpan.className = cls.path;
      pathSpan.title = file.path;
      pathSpan.textContent = file.path;
      row.append(icon, content, pathSpan);

      row.addEventListener("mouseenter", () => {
        this.selectedIndex = i;
        this.updateSelection();
      });
      row.addEventListener("click", () => this.pick(file));

      resultsHost.appendChild(row);
    });

    this.opts.onRendered?.();
  }

  private updateSelection(): void {
    const cls = this.classes();
    const rows = Array.from(
      this.opts.resultsHost.querySelectorAll("[data-index]"),
    );
    rows.forEach((el, i) => {
      const selected = i === this.selectedIndex;
      el.classList.toggle(cls.selected, selected);
      if (selected) (el as HTMLElement).scrollIntoView({ block: "nearest" });
    });
  }

  // ── VS Code Explorer drop target ───────────────────────────────────

  private attachDropTarget(): void {
    const host = this.opts.resultsHost;

    const showOverlay = (valid: boolean) => {
      host.innerHTML = "";
      host.classList.add("file-search-picker-dropzone");
      host.classList.toggle("is-unsupported", !valid);
      const msg = document.createElement("div");
      msg.className = "file-search-picker-dropzone-message";
      msg.textContent = valid ? "Drop to link" : "Not supported";
      if (!valid) {
        const hint = document.createElement("div");
        hint.className = "file-search-picker-dropzone-hint";
        hint.textContent = "Drag from the Explorer panel instead";
        msg.appendChild(hint);
      }
      host.appendChild(msg);
    };

    const clearOverlay = () => {
      host.classList.remove("file-search-picker-dropzone", "is-unsupported");
      this.renderResults(this.files);
    };

    host.addEventListener("dragenter", (e: DragEvent) => {
      e.preventDefault();
      this.dragDepth++;
      if (this.dragDepth === 1) {
        showOverlay(isVscodeExplorerDrag(e.dataTransfer));
      }
    });

    host.addEventListener("dragover", (e: DragEvent) => {
      e.preventDefault();
    });

    host.addEventListener("dragleave", () => {
      this.dragDepth = Math.max(0, this.dragDepth - 1);
      if (this.dragDepth === 0) clearOverlay();
    });

    host.addEventListener("drop", (e: DragEvent) => {
      e.preventDefault();
      this.dragDepth = 0;
      const dt = e.dataTransfer;
      const dropped = extractExplorerDropPaths(dt);
      const first = dropped[0];
      if (!first) {
        clearOverlay();
        return;
      }
      this.resolveDroppedFile(first.sourcePath, first.fileName);
    });
  }

  private resolveDroppedFile(sourcePath: string, fileName: string): void {
    this.dropRequestId = nextDropRequestId();
    const cls = this.classes();
    this.opts.resultsHost.classList.remove(
      "file-search-picker-dropzone",
      "is-unsupported",
    );
    this.opts.resultsHost.innerHTML = "";
    const loading = document.createElement("div");
    loading.className = cls.empty;
    loading.textContent = "Linking…";
    this.opts.resultsHost.appendChild(loading);

    postTypedMessage(MessageType.RESOLVE_DROPPED_FILE, {
      sourcePath,
      fileName,
      requestId: this.dropRequestId,
    });
  }
}
