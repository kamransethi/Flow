/**
 * Document audit section of the Issues tab (Inspector).
 *
 * Checks this document's images, links and heading anchors, and lists what is
 * broken with fix actions:
 *   - Suggestion buttons for one-click fixes, with a hover preview
 *   - Browse (file picker via the extension host)
 *   - A manual value and Apply fix
 *
 * Loading, error (with Retry) and empty states use the shared inline
 * components; the tab-level "No issues found" comes from the Issues tab.
 */

import type { Editor } from "@tiptap/core";
import type { AuditIssue, AuditIssueType } from "../core/auditDocument";
import {
  handleAuditCheckResult,
  handleAuditPickFileResult,
  requestFilePickerForIssue,
  runAudit,
} from "../core/auditDocument";
import { onHostMessage } from "../core/hostMessageRouter";
import { MessageType } from "../../shared/messageTypes";
import { registerAuditStarter } from "../core/auditTrigger";
import { registerIssuesSection } from "../core/issuesSections";
import { attachHoverCard } from "../core/uiDomOverlays";
import { createButton, createIcon } from "../core/uiDomButtons";
import {
  createEmptyState,
  createInlineError,
  createInlineProgress,
  createInlineStatus,
  createInput,
} from "../core/uiDomFields";

onHostMessage(MessageType.AUDIT_CHECK_FILE_RESULT, (message) => {
  handleAuditCheckResult(
    message.requestId,
    message.exists,
    message.suggestions,
  );
});
onHostMessage(MessageType.AUDIT_PICK_FILE_RESULT, (message) => {
  handleAuditPickFileResult(message.requestId, message.path);
});

// ─── Fix helpers ───────────────────────────────────────────────────────────

function applyImageFix(editor: Editor, target: string, newSrc: string): void {
  const { state, view } = editor;
  let found = false;

  state.doc.descendants((node, pos) => {
    if (found) return false;
    if (
      node.type.name === "image" &&
      (node.attrs["markdown-src"] || node.attrs.src) === target
    ) {
      const newAttrs = { ...node.attrs, src: newSrc, "markdown-src": newSrc };
      const tr = state.tr.setNodeMarkup(pos, undefined, newAttrs);
      view.dispatch(tr);
      found = true;
      return false;
    }
    return true;
  });
}

function applyLinkFix(editor: Editor, target: string, newHref: string): void {
  const { state, view } = editor;
  let tr = state.tr;
  let updated = false;

  state.doc.descendants((node, pos) => {
    if (!node.isText) return;
    const linkMark = node.marks.find((m) => m.type.name === "link");
    if (!linkMark || linkMark.attrs.href !== target) return;

    const from = pos;
    const to = pos + node.nodeSize;
    const newMark = linkMark.type.create({ ...linkMark.attrs, href: newHref });
    tr = tr.removeMark(from, to, linkMark.type).addMark(from, to, newMark);
    updated = true;
  });

  if (updated) {
    view.dispatch(tr);
  }
}

function applyFix(editor: Editor, issue: AuditIssue, newValue: string): void {
  if (issue.type === "image") {
    applyImageFix(editor, issue.target, newValue);
  } else if (issue.type === "link") {
    applyLinkFix(editor, issue.target, newValue);
  } else if (issue.type === "heading") {
    // Heading fix: update the anchor href from #old to #new
    applyLinkFix(editor, `#${issue.target}`, `#${newValue}`);
  }
}

// ─── Suggestion preview ────────────────────────────────────────────────────

function isImageExtension(path: string): boolean {
  return /\.(png|jpg|jpeg|gif|webp|svg|bmp|ico)$/i.test(path);
}

function previewLine(className: string, text: string): HTMLElement {
  const line = document.createElement("div");
  line.className = className;
  line.textContent = text;
  return line;
}

/** Fills a hover card with an image or file preview for a suggested path. */
function attachSuggestionPreview(
  trigger: HTMLElement,
  issue: AuditIssue,
  suggestion: string,
): { destroy(): void } {
  let token = 0;
  return attachHoverCard(trigger, {
    label: "Suggestion preview",
    openDelay: 150,
    render: (card) => {
      const current = ++token;
      const asImage = issue.type === "image" || isImageExtension(suggestion);
      card.appendChild(
        previewLine(
          "ui-issue-preview-title",
          asImage ? "Image preview" : "File preview",
        ),
      );
      const resolveImagePath = (
        window as unknown as {
          resolveImagePath?: (p: string) => Promise<string>;
        }
      ).resolveImagePath;
      if (asImage && typeof resolveImagePath === "function") {
        void resolveImagePath(suggestion).then((resolved) => {
          if (current !== token || !card.isConnected) return;
          const img = document.createElement("img");
          img.className = "ui-issue-preview-image";
          img.src = resolved;
          img.alt = "";
          card.appendChild(img);
        });
      } else {
        card.appendChild(previewLine("ui-issue-preview-path", suggestion));
      }
    },
  });
}

// ─── Issue item ────────────────────────────────────────────────────────────

function fixPlaceholder(type: AuditIssueType): string {
  if (type === "image") return "Fix image path…";
  if (type === "heading") return "Fix anchor…";
  return "Fix link…";
}

interface IssueItemHooks {
  /** An issue was fixed; the row is already removed. */
  onFixed(): void;
  pickFile(type: AuditIssueType): Promise<string | null>;
}

function buildIssueItem(
  editor: Editor,
  issue: AuditIssue,
  hooks: IssueItemHooks,
): HTMLElement {
  const item = document.createElement("div");
  item.className = "ui-issue";
  const cleanups: Array<() => void> = [];

  const resolve = (value: string): void => {
    applyFix(editor, issue, value);
    for (const cleanup of cleanups) cleanup();
    item.remove();
    hooks.onFixed();
  };

  const message = document.createElement("div");
  message.className = "ui-issue-message";
  const icon = createIcon("error", 16);
  icon.classList.add("ui-issue-icon");
  const messageText = document.createElement("span");
  messageText.textContent = issue.message;
  message.append(icon, messageText);
  item.appendChild(message);

  const suggestions = issue.suggestions ?? [];
  if (issue.type === "heading" && suggestions.length > 0) {
    const hint = document.createElement("div");
    hint.className = "ui-issues-note";
    hint.textContent = "The heading may have been renamed or updated:";
    item.appendChild(hint);
  }

  if (suggestions.length > 0) {
    const row = document.createElement("div");
    row.className = "ui-issue-suggestions";
    for (const suggestion of suggestions) {
      const button = createButton({
        label: suggestion.split("/").pop() ?? suggestion,
        variant: "secondary",
        size: "sm",
        title: suggestion,
        onClick: () => resolve(suggestion),
      });
      button.dataset.role = "suggestion";
      cleanups.push(attachSuggestionPreview(button, issue, suggestion).destroy);
      row.appendChild(button);
    }
    item.appendChild(row);
  }

  if (issue.type === "image" || issue.type === "link") {
    const browse = createButton({
      label: "Browse…",
      variant: "ghost",
      size: "sm",
      iconStart: "folder-opened",
      onClick: () => {
        // Link issues accept any file; image issues only images.
        const fileType = issue.type === "image" ? "image" : "any";
        void hooks.pickFile(fileType as AuditIssueType).then((path) => {
          if (path) resolve(path);
        });
      },
    });
    browse.dataset.role = "browse";
    item.appendChild(browse);
  }

  const manual = document.createElement("div");
  manual.className = "ui-issue-manual";
  const input = createInput({
    size: "sm",
    placeholder: fixPlaceholder(issue.type),
    ariaLabel: fixPlaceholder(issue.type).replace("…", ""),
    autocomplete: "off",
  });
  input.dataset.role = "manual-input";
  const apply = createButton({
    label: "Apply fix",
    variant: "secondary",
    size: "sm",
    onClick: () => {
      const value = input.value.trim();
      if (value) resolve(value);
    },
  });
  apply.dataset.role = "manual-fix";
  manual.append(input, apply);
  item.appendChild(manual);

  return item;
}

/** Draws the findings into `container`; calls `onChange` with the remaining count after each fix. */
export function renderAuditIssues(
  container: HTMLElement,
  editor: Editor,
  issues: AuditIssue[],
  hooks: {
    onChange(remaining: number): void;
    pickFile?: (type: AuditIssueType) => Promise<string | null>;
  },
): void {
  container.replaceChildren();
  const list = document.createElement("div");
  list.className = "ui-issue-list";
  container.appendChild(list);

  const showEmpty = (): void => {
    list.replaceWith(
      createEmptyState({
        icon: "check",
        title: "No audit findings",
        description: "Images, links and anchors in this document resolve.",
      }),
    );
  };

  const itemHooks: IssueItemHooks = {
    pickFile: hooks.pickFile ?? requestFilePickerForIssue,
    onFixed: () => {
      const remaining = list.children.length;
      hooks.onChange(remaining);
      if (remaining === 0) showEmpty();
    },
  };

  for (const issue of issues) {
    list.appendChild(buildIssueItem(editor, issue, itemHooks));
  }
  if (issues.length === 0) showEmpty();
}

// ─── Section ───────────────────────────────────────────────────────────────

export interface AuditSectionDeps {
  run(editor: Editor): Promise<AuditIssue[]>;
  pickFile?(type: AuditIssueType): Promise<string | null>;
}

export function mountAuditSection(
  container: HTMLElement,
  ctx: {
    getEditor(): Editor | null;
    setCount(count: number | null): void;
  },
  deps: AuditSectionDeps = { run: runAudit },
): { dispose(): void; refresh(): void; recheck(): void } {
  let disposed = false;
  let runId = 0;
  let checkedDoc: unknown = null;
  let running = false;

  const showStale = (): void => {
    const editor = ctx.getEditor();
    const existing = container.querySelector(".ui-issues-stale");
    const stale = !!editor && !!checkedDoc && editor.state.doc !== checkedDoc;
    if (!stale) {
      existing?.remove();
      return;
    }
    if (existing) return;
    const note = createInlineStatus(
      "info",
      "The document changed since the last check.",
    );
    note.classList.add("ui-issues-stale");
    container.prepend(note);
  };

  const check = (): void => {
    const editor = ctx.getEditor();
    const id = ++runId;
    if (!editor) {
      ctx.setCount(null);
      container.replaceChildren(
        createEmptyState({
          icon: "file",
          title: "No document to check",
          description: "Open a Markdown document to audit its links and media.",
        }),
      );
      return;
    }
    ctx.setCount(null);
    checkedDoc = editor.state.doc;
    running = true;
    container.replaceChildren(
      createInlineProgress({ label: "Checking links and images…" }),
    );
    deps
      .run(editor)
      .then((issues) => {
        if (disposed || id !== runId) return;
        running = false;
        ctx.setCount(issues.length);
        renderAuditIssues(container, editor, issues, {
          onChange: (remaining) => ctx.setCount(remaining),
          pickFile: deps.pickFile,
        });
      })
      .catch((error: unknown) => {
        if (disposed || id !== runId) return;
        running = false;
        container.replaceChildren(
          createInlineError({
            message: "Could not check this document.",
            reason: error instanceof Error ? error.message : undefined,
            hint: "Check that the extension is running, then try again.",
            onRetry: check,
          }),
        );
      });
  };

  /** An outside start request: skip it while this document is being checked. */
  const start = (): void => {
    const editor = ctx.getEditor();
    if (running && editor && editor.state.doc === checkedDoc) return;
    check();
  };

  check();
  const unregisterStarter = registerAuditStarter(start);
  return {
    dispose() {
      disposed = true;
      unregisterStarter();
      container.replaceChildren();
    },
    refresh: showStale,
    recheck: check,
  };
}

registerIssuesSection({
  id: "audit",
  title: "Document audit",
  order: 20,
  mount: (container, ctx) => mountAuditSection(container, ctx),
});
