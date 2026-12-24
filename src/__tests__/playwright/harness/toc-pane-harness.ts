/**
 * Inspector Test Harness for Playwright Component Tests
 *
 * Mounts the Inspector (the right-hand panel formerly called the navigation
 * pane) without VS Code or TipTap dependencies and exposes a minimal API on
 * `window` for Playwright to drive.
 *
 * Exposed API (window.tocPaneAPI):
 *   createPane(opts?: { onGitHistory?: boolean; onGitDiff?: boolean }): void
 *   setFrontmatter(yaml: string | null): void
 *   setGitHistory(commits: GitCommit[]): void
 *   showDiffOverlay(diff: string, hash: string, msg: string): void
 *   setReferences(outgoing: Ref[], backlinks: Ref[]): void
 *   setAnchors(anchors: TocPaneAnchor[]): void
 *   setActiveTab(tab: 'outline' | 'properties' | 'links'): void
 *   getMessagesPosted(): unknown[]
 *   clearMessages(): void
 *   getHistoryRequests(): string[]
 *   getDiffRequests(): string[]
 *   getNavigated(): string[]
 */

import {
  createInspector,
  type GitCommit,
  type InspectorController,
  type NavigationReferenceItem,
  type TocPaneAnchor,
} from "../../../webview/features/inspector/inspectorFeature";

// ── Mock vscode ──────────────────────────────────────────────────────────────

const messagesPosted: unknown[] = [];

const vscodeMock = {
  postMessage: (msg: unknown) => {
    messagesPosted.push(msg);
  },
};

// ── Harness state ────────────────────────────────────────────────────────────

let pane: InspectorController | null = null;
const historyRequests: string[] = [];
const diffRequests: string[] = [];
const navigated: string[] = [];

// ── API ──────────────────────────────────────────────────────────────────────

interface CreatePaneOptions {
  onGitHistory?: boolean;
  onGitDiff?: boolean;
}

declare global {
  interface Window {
    tocPaneAPI: unknown;
  }
}

window.tocPaneAPI = {
  createPane(opts: CreatePaneOptions = {}) {
    if (pane) {
      pane.destroy();
      pane = null;
    }
    historyRequests.length = 0;
    diffRequests.length = 0;
    navigated.length = 0;

    const mount = document.getElementById("pane-mount") as HTMLElement;
    mount.innerHTML = "";

    pane = createInspector(
      {
        mount,
        onNavigate: (anchor) => {
          navigated.push(anchor.id);
        },
        ...(opts.onGitHistory !== false && {
          onGitHistoryRequest: () => {
            historyRequests.push("requested");
          },
        }),
        ...(opts.onGitDiff !== false && {
          onGitDiffRequest: (commitHash: string) => {
            diffRequests.push(commitHash);
          },
        }),
      },
      vscodeMock,
    );

    pane.setVisible(true);
  },

  setFrontmatter(yaml: string | null) {
    pane?.setFrontmatter(yaml);
  },

  setGitHistory(commits: GitCommit[]) {
    pane?.setGitHistory(commits);
  },

  showDiffOverlay(diff: string, hash: string, message: string) {
    // Inspector.showDiffOverlay takes (original: string, modified: string, label: string).
    // Pass empty string as original so the MergeView renders the diff text as
    // fully-added content — sufficient for overlay visibility / back-button tests.
    const label = `${hash.slice(0, 7)}: ${message}`;
    pane?.showDiffOverlay("", diff, label);
  },

  setReferences(
    outgoing: NavigationReferenceItem[],
    backlinks: NavigationReferenceItem[],
  ) {
    pane?.setReferences({ outgoing, backlinks });
  },

  setAnchors(anchors: TocPaneAnchor[]) {
    pane?.update(anchors);
  },

  setActiveTab(tab: "outline" | "properties" | "links") {
    pane?.setActiveTab(tab);
  },

  getMessagesPosted(): unknown[] {
    return [...messagesPosted];
  },

  clearMessages() {
    messagesPosted.length = 0;
  },

  getHistoryRequests(): string[] {
    return [...historyRequests];
  },

  getDiffRequests(): string[] {
    return [...diffRequests];
  },

  getNavigated(): string[] {
    return [...navigated];
  },
};
