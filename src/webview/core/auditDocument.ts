/**
 * Audit Document feature.
 *
 * Scans a TipTap editor document for broken links and missing images,
 * then returns a structured list of issues.
 *
 * Communication with the extension host uses the VS Code webview message API:
 *   - type 'auditCheckFile'  → check if a local file exists
 *   - type 'auditPickFile'   → open a file picker for manual fix
 *
 * Extension replies (auditCheckFileResult / auditPickFileResult) reach
 * handleAuditCheckResult / handleAuditPickFileResult via auditSection.
 *
 * Remote URLs are never checked. A check the host does not answer is
 * "unknown" and produces no issue.
 */

import type { Editor } from "@tiptap/core";
import { MessageType } from "../../shared/messageTypes";
import { generateGfmSlug, generateLegacySlug } from "../../shared/headingUtils";

// ─── Types ────────────────────────────────────────────────────────────────────

export type AuditIssueType = "image" | "link" | "heading";

export interface AuditIssue {
  type: AuditIssueType;
  message: string;
  target: string;
  suggestions?: string[];
  /** ProseMirror document position of the affected node. */
  pos: number;
  /** Node size (for selection). */
  nodeSize: number;
}

// ─── Internal callback stores ─────────────────────────────────────────────────

type FileCheckCallback = (exists: boolean, suggestions?: string[]) => void;
type PickFileCallback = (path: string | null) => void;

const pendingFileChecks = new Map<string, FileCheckCallback>();
const pendingPickFile = new Map<string, PickFileCallback>();

// ─── VS Code API helpers ──────────────────────────────────────────────────────
//
// Deliberately reads `window.vscode` directly on every call rather than the
// shared `getVscodeApi()` accessor (spec 105 US4): that accessor prefers a
// cached `acquireVsCodeApi()` result, which the Jest test setup always
// provides a mock for — so tests here that reassign `window.vscode` per
// test (the codebase's common pattern, see `auditDocument.test.ts`) would
// have their mock silently ignored. Kept here as a documented exception
// rather than migrating this one call site and breaking that convention.

function getVscode(): { postMessage: (msg: unknown) => void } | null {
  return (
    (window as unknown as { vscode?: { postMessage: (msg: unknown) => void } })
      .vscode ?? null
  );
}

function generateRequestId(): string {
  return `audit-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// ─── Extension → Webview callbacks ───────────────────────────────────────────

/**
 * Call this from the message handler when the extension replies to auditCheckFileResult.
 */
export function handleAuditCheckResult(
  requestId: string,
  exists: boolean,
  suggestions?: string[],
): void {
  const cb = pendingFileChecks.get(requestId);
  if (cb) {
    pendingFileChecks.delete(requestId);
    cb(exists, suggestions);
  }
}

/**
 * Call this from the message handler when the extension replies to auditPickFile.
 */
export function handleAuditPickFileResult(
  requestId: string,
  path: string | null,
): void {
  const cb = pendingPickFile.get(requestId);
  if (cb) {
    pendingPickFile.delete(requestId);
    cb(path);
  }
}

// ─── File / URL check helpers ─────────────────────────────────────────────────

/** Any `scheme:` target (http, mailto, data, ...) except a Windows drive path. */
function isNonLocalTarget(target: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(target) && !/^[a-z]:[\\/]/i.test(target);
}

function isHeadingAnchor(target: string): boolean {
  return target.startsWith("#");
}

/**
 * Request a file existence check for a local path.
 * Resolves with `{ missing, suggestions }` once the extension responds.
 * No reply within 5 seconds (or no host) resolves as not missing: unknown
 * must never be reported as a broken reference.
 */
function checkLocalFile(
  path: string,
): Promise<{ missing: boolean; suggestions: string[] }> {
  return new Promise((resolve) => {
    const vscode = getVscode();
    if (!vscode) {
      resolve({ missing: false, suggestions: [] });
      return;
    }

    const requestId = generateRequestId();
    const timeout = setTimeout(() => {
      pendingFileChecks.delete(requestId);
      resolve({ missing: false, suggestions: [] });
    }, 5000);

    pendingFileChecks.set(requestId, (exists, suggestions = []) => {
      clearTimeout(timeout);
      resolve({ missing: !exists, suggestions });
    });

    vscode.postMessage({ type: MessageType.AUDIT_CHECK_FILE, requestId, path });
  });
}

// ─── Heading anchor helpers ───────────────────────────────────────────────────

/** Every anchor that reaches a heading in the editor document: GitHub slugs
 * plus the legacy slugs Flow used to write, so old links aren't flagged. */
function collectHeadingSlugs(editor: Editor): Set<string> {
  const githubSlugs = new Set<string>();
  const legacySlugs = new Set<string>();
  editor.state.doc.descendants((node) => {
    if (node.type.name === "heading") {
      generateGfmSlug(node.textContent, githubSlugs);
      generateLegacySlug(node.textContent, legacySlugs);
    }
  });
  return new Set([...githubSlugs, ...legacySlugs]);
}

// ─── Core audit logic ─────────────────────────────────────────────────────────

/**
 * Scan the editor document for broken images, links, and heading anchors.
 * Returns a list of issues (may be empty if the document is healthy).
 */
export async function runAudit(editor: Editor): Promise<AuditIssue[]> {
  const issues: AuditIssue[] = [];
  const headingSlugs = collectHeadingSlugs(editor);

  type PendingCheck = Promise<AuditIssue | null>;
  const checks: PendingCheck[] = [];

  editor.state.doc.descendants((node, pos) => {
    // ── Image nodes ──────────────────────────────────────────────────────
    if (node.type.name === "image") {
      // markdown-src is the path as written; src may be a resolved webview URI.
      const src: string = node.attrs["markdown-src"] || node.attrs.src || "";

      if (!src) {
        issues.push({
          type: "image",
          message: "Image has no source path.",
          target: "",
          pos,
          nodeSize: node.nodeSize,
        });
        return;
      }

      if (!isNonLocalTarget(src)) {
        checks.push(
          checkLocalFile(src).then(({ missing, suggestions }) =>
            missing
              ? {
                  type: "image" as const,
                  message: `Image file not found: ${src}`,
                  target: src,
                  suggestions,
                  pos,
                  nodeSize: node.nodeSize,
                }
              : null,
          ),
        );
      }
    }

    // ── Link marks ───────────────────────────────────────────────────────
    node.marks?.forEach((mark) => {
      if (mark.type.name !== "link") return;

      const href: string = mark.attrs.href ?? "";
      if (!href) return;

      if (isHeadingAnchor(href)) {
        const anchor = href.slice(1); // remove leading '#'
        if (!headingSlugs.has(anchor)) {
          issues.push({
            type: "heading",
            message: `Heading anchor not found: ${href}`,
            target: anchor,
            pos,
            nodeSize: node.nodeSize,
          });
        }
      } else if (!isNonLocalTarget(href)) {
        checks.push(
          checkLocalFile(href).then(({ missing, suggestions }) =>
            missing
              ? {
                  type: "link" as const,
                  message: `Linked file not found: ${href}`,
                  target: href,
                  suggestions,
                  pos,
                  nodeSize: node.nodeSize,
                }
              : null,
          ),
        );
      }
    });
  });

  const asyncResults = await Promise.all(checks);
  for (const result of asyncResults) {
    if (result !== null) {
      issues.push(result);
    }
  }

  return issues;
}

// ─── File picker integration ──────────────────────────────────────────────────

/**
 * Open the extension's file picker for an issue of the given type.
 * Resolves with the selected path, or null if cancelled.
 */
export function requestFilePickerForIssue(
  type: AuditIssueType,
): Promise<string | null> {
  return new Promise((resolve) => {
    const vscode = getVscode();
    if (!vscode) {
      resolve(null);
      return;
    }

    const requestId = generateRequestId();
    const timeout = setTimeout(() => {
      pendingPickFile.delete(requestId);
      resolve(null);
    }, 30000); // 30s timeout for user interaction

    pendingPickFile.set(requestId, (path) => {
      clearTimeout(timeout);
      resolve(path);
    });

    vscode.postMessage({
      type: MessageType.AUDIT_PICK_FILE,
      requestId,
      fileType: type,
    });
  });
}
