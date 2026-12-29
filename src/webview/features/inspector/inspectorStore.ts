/**
 * Data shared between the Inspector shell and its tabs.
 *
 * Tabs register through `core/inspectorTabs.ts` with only a container to mount
 * into, so the document-derived data (headings, frontmatter, git history,
 * references) lives here and each tab subscribes to the topic it renders.
 */

import { MessageType } from "../../../shared/messageTypes";
import type { LocalGraphResultPayload } from "../../../shared/messageTypes";
import type { VsCodeApi } from "../../utils/vscodeApi";

export type TocPaneAnchor = {
  id: string;
  textContent: string;
  level: number;
  itemIndex: number | string;
  pos: number;
  isActive: boolean;
};

export type NavigationReferenceItem = {
  key: string;
  notePath: string;
  title: string;
  fragment: string | null;
  occurrenceCount: number;
  broken: boolean;
  rawHref: string;
  linkType: "wikilink" | "markdown";
  context?: string;
};

export type NavigationReferences = {
  outgoing: NavigationReferenceItem[];
  backlinks: NavigationReferenceItem[];
  unlinkedMentions?: NavigationReferenceItem[];
};

export type GitCommit = {
  hash: string;
  shortHash: string;
  message: string;
  date: number;
  author?: string;
};

export type InspectorTopic =
  "anchors" | "frontmatter" | "history" | "references" | "localGraph";

export type LinksStatus = "loading" | "ready" | "error";

export type InspectorCallbacks = {
  onNavigate: (anchor: TocPaneAnchor) => void;
  /** Select the link a Links tab row stands for in the editor. */
  onSelectLink?: (reference: NavigationReferenceItem) => void;
  onGitHistoryRequest?: () => void;
  onGitDiffRequest?: (commitHash: string) => void;
  onGitRestoreRequest?: (commitHash: string) => void;
  onWorkingDiffRequest?: () => void;
};

/** How long a links refresh may stay unanswered before it counts as failed. */
export const LINKS_REQUEST_TIMEOUT_MS = 10_000;

export class InspectorStore {
  anchors: TocPaneAnchor[] = [];
  frontmatter: string | null = null;
  /** `null` until the first git history reply. */
  history: GitCommit[] | null = null;
  /** `null` until the first navigation context reply. */
  references: NavigationReferences | null = null;
  /** `null` until the first local graph reply (spec 143). */
  localGraph: LocalGraphResultPayload | null = null;
  linksStatus: LinksStatus = "loading";
  linksRefreshing = false;

  private readonly listeners = new Map<InspectorTopic, Set<() => void>>();
  private historyRequested = false;
  private linksTimer: number | null = null;

  constructor(
    readonly vscode: VsCodeApi,
    readonly callbacks: InspectorCallbacks,
  ) {}

  subscribe(topic: InspectorTopic, listener: () => void): () => void {
    let set = this.listeners.get(topic);
    if (!set) {
      set = new Set();
      this.listeners.set(topic, set);
    }
    set.add(listener);
    return () => set.delete(listener);
  }

  private emit(topic: InspectorTopic): void {
    this.listeners.get(topic)?.forEach((listener) => listener());
  }

  setAnchors(anchors: TocPaneAnchor[]): void {
    this.anchors = anchors;
    this.emit("anchors");
  }

  setFrontmatter(yaml: string | null): void {
    this.frontmatter = yaml;
    this.emit("frontmatter");
  }

  setHistory(commits: GitCommit[]): void {
    this.history = commits;
    this.emit("history");
  }

  /** Ask the host for the git history once; later calls are no-ops. */
  requestHistory(): void {
    if (this.historyRequested || !this.callbacks.onGitHistoryRequest) return;
    this.historyRequested = true;
    this.callbacks.onGitHistoryRequest();
  }

  setReferences(references: NavigationReferences): void {
    this.clearLinksTimer();
    this.references = references;
    this.linksStatus = "ready";
    this.linksRefreshing = false;
    this.emit("references");
  }

  setLocalGraph(graph: LocalGraphResultPayload): void {
    this.localGraph = graph;
    this.emit("localGraph");
  }

  /** Ask the host for the workspace link graph around this document. */
  requestLocalGraph(): void {
    this.vscode?.postMessage({ type: MessageType.LOCAL_GRAPH_REQUEST });
  }

  /** Re-index this document's links on the host and wait for the reply. */
  requestLinksRefresh(): void {
    if (this.linksRefreshing) return;
    this.linksRefreshing = true;
    if (this.references === null) this.linksStatus = "loading";
    else if (this.linksStatus === "error") this.linksStatus = "ready";
    this.clearLinksTimer();
    this.linksTimer = window.setTimeout(() => {
      this.linksTimer = null;
      this.linksRefreshing = false;
      this.linksStatus = "error";
      this.emit("references");
    }, LINKS_REQUEST_TIMEOUT_MS);
    this.vscode?.postMessage({ type: MessageType.REFRESH_DOCUMENT_LINKS });
    this.emit("references");
  }

  selectLink(reference: NavigationReferenceItem): void {
    this.callbacks.onSelectLink?.(reference);
  }

  openNote(notePath: string): void {
    this.vscode?.postMessage({
      type: MessageType.OPEN_FILE_LINK,
      path: notePath,
    });
  }

  dispose(): void {
    this.clearLinksTimer();
    this.listeners.clear();
  }

  private clearLinksTimer(): void {
    if (this.linksTimer !== null) {
      window.clearTimeout(this.linksTimer);
      this.linksTimer = null;
    }
  }
}

let current: InspectorStore | null = null;

export function setCurrentInspectorStore(store: InspectorStore | null): void {
  current = store;
}

/** The store of the live Inspector; tabs call this when they mount. */
export function currentInspectorStore(): InspectorStore {
  if (!current) throw new Error("The Inspector has not been created yet");
  return current;
}
