/**
 * Abstract controller interfaces owned by Webview Core.
 * Feature implementations must be assignable to these types (structural typing).
 *
 * Also re-exports navigation data types (GitCommit, Navigation*Payload) that
 * both editorState.ts and messageHandler.ts need without importing from features/.
 */

import type { Editor } from "@tiptap/core";

/** The floating formatting bar (implemented by BubbleMenuView.ts). */
export type FloatingBarController = {
  element: HTMLElement;
  /** Build the real toolbar buttons once the TipTap `Editor` exists. Idempotent. */
  attach: (editor: Editor) => void;
  refresh: () => void;
  destroy: () => void;
};

export type SpellCheckContext = {
  word: string;
  from: number;
  to: number;
  suggestions: string[];
};

export type ContextMenuController = {
  show(x: number, y: number): void;
  hide(): void;
  updateSpellContext(ctx: SpellCheckContext | null): void;
  destroy(): void;
};

export type TableContextMenuController = {
  show(x: number, y: number): void;
  hide(): void;
  updateSpellContext(ctx: SpellCheckContext | null): void;
  destroy(): void;
};

export type ImageContextMenuController = {
  show(
    x: number,
    y: number,
    imageEl: HTMLImageElement,
    pos: number,
    isExternal: boolean,
  ): void;
  hide(): void;
  destroy(): void;
};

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

export type NavigationContextResultPayload = {
  type: "navigationContextResult";
  requestId: string;
  documentUri: string;
  headings: Array<{
    id: string;
    text: string;
    level: number;
    pos: number;
  }>;
  references: {
    outgoing: NavigationReferenceItem[];
    backlinks: NavigationReferenceItem[];
    unlinkedMentions?: NavigationReferenceItem[];
  };
};

export type NavigationSearchResultPayload = {
  type: "navigationSearchResult";
  requestId: string;
  query: string;
  results: Array<{
    resultId: string;
    blockId: string;
    snippet: string;
    pos: number;
    matchIndex?: number;
  }>;
};

export type NavigationStatusPayload = {
  type: "navigationStatus";
  level: "info" | "warning";
  code:
    | "EXACT_TARGET_RESOLVED"
    | "FALLBACK_TO_NEAREST_BLOCK"
    | "REFERENCE_TARGET_BROKEN"
    | "NO_RESULTS";
  message: string;
};

export type GitCommit = {
  hash: string;
  shortHash: string;
  message: string;
  date: number;
  author?: string;
};

export type TocPaneController = {
  update(anchors: TocPaneAnchor[]): void;
  setActiveTab(tab: "headings" | "properties" | "search"): void;
  setReferences(references: {
    outgoing: NavigationReferenceItem[];
    backlinks: NavigationReferenceItem[];
  }): void;
  setSearchResults(results: NavigationSearchResultPayload["results"]): void;
  setStatusMessage(message: string | null): void;
  setVisible(visible: boolean): void;
  toggle(): void;
  isVisible(): boolean;
  destroy(): void;
  getFilterQuery(): string;
  setFrontmatter(yaml: string | null): void;
  setGitHistory(commits: GitCommit[]): void;
  showDiffOverlay(original: string, modified: string, label: string): void;
};
