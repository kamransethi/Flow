/**
 * Graph View contract types — host <-> webview protocol for the knowledge-graph panel.
 *
 * Purely-data types extracted from messageTypes.ts for domain co-location.
 * messageTypes.ts re-exports all of these for backward compat.
 */

export type GraphRefreshReason =
  | "panel_opened"
  | "scope_changed"
  | "index_changed"
  | "active_document_changed"
  | "user_requested";

export type GraphContractNode = {
  nodeId: string;
  title: string;
  kind: "resolved" | "unresolved" | "asset";
  isActive: boolean;
  uri?: string;
  workspacePath?: string;
  /** Workspace-relative path (notes and assets), for folder labels and search. */
  relativePath?: string;
  /** Frontmatter properties, keyed by lower-case key. */
  properties?: Record<string, string>;
  tags?: Array<{ label: string }>;
  /**
   * A "Missing note" (spec 130): one synthetic `"unresolved"` node per
   * normalised missing target, merging unresolved wikilinks and broken
   * Markdown links (fs-truth `computeBrokenMarkdownLinks`). Drawn as a dashed
   * coral ring labelled "<title> (missing)".
   */
  isMissing?: boolean;
  /** A placeholder target such as `tbd` or `todo`, not a real missing note. */
  isPlaceholder?: boolean;
  /** Every link that points at this missing target. Only on missing nodes. */
  occurrences?: GraphMissingOccurrence[];
};

/** One link to a missing target: where it is written and how. */
export type GraphMissingOccurrence = {
  /** Workspace-relative path of the note holding the link. */
  sourcePath: string;
  /** 1-based line of the link; 0 for a front-matter relationship. */
  lineNumber: number;
  /** The link target as written, e.g. `q3-plan` or `./q3-plan.md`. */
  rawTarget: string;
  /** The source line around the link. */
  context?: string;
  linkType?: "wikilink" | "markdown";
  reason?:
    "unresolved-wikilink" | "missing-file" | "missing-heading" | "legacy-slug";
};

export type GraphContractEdge = {
  edgeId: string;
  sourceNodeId: string;
  targetNodeId: string;
  isResolved: boolean;
  linkType?: "wikilink" | "markdown";
  /** 1-based line in the source note; 0 for frontmatter. */
  lineNumber?: number;
  /** The source line around the link. */
  context?: string;
  rawTarget?: string;
};

export type GraphContractPayload = {
  reason: GraphRefreshReason;
  graph: {
    nodes: GraphContractNode[];
    edges: GraphContractEdge[];
  };
  activeUri: string | null;
  emptyState?: {
    title: string;
    description: string;
  } | null;
};

export type GraphLabelMode = "hover" | "zoom" | "always";
export type GraphColorBy = "none" | "directory" | "type";
/** What the edges mean (spec 171): note links, or folders containing notes. */
export type GraphStructure = "links" | "folders";
export type GraphGroupMatchProperty = "type" | "path" | "tag" | "title";

/** A user-defined colour group; `colorIndex` picks a slot of the graph palette. */
export type GraphGroupSetting = {
  id: string;
  label: string;
  colorIndex: number;
  enabled: boolean;
  match: { property: GraphGroupMatchProperty; value: string };
};

/**
 * Graph panel view settings, saved per workspace (host workspaceState) so they
 * survive closing the panel (spec 125, WP-B). The webview normalises whatever
 * the host returns (`normalizeGraphSettings`), so old or partial values are safe.
 */
export type GraphViewSettings = {
  version: 1;
  viewMode: "2d" | "3d";
  /** Slow cinematic orbit in the 3D overview (spec 183); pauses while exploring. */
  autoOrbit: boolean;
  structure: GraphStructure;
  /** Label strategy shared by the 2D and 3D canvases (spec 143). */
  labels: GraphLabelMode;
  sheetOpen: boolean;
  advancedOpen: boolean;
  colorBy: GraphColorBy;
  show: {
    tags: boolean;
    attachments: boolean;
    images: boolean;
    /**
     * Missing notes: unresolved wikilinks and broken Markdown links, one
     * merged category since spec 130. A stored legacy `brokenLinks: true`
     * turns this on when settings are normalised.
     */
    missingNotes: boolean;
  };
  groups: GraphGroupSetting[];
  display: {
    labelSize: number;
    labelFade: number;
    nodeSize: number;
    linkWidth: number;
    linkFlow: "forward" | "off" | "reverse";
    neighborDepth: number;
    centerOnSelect: boolean;
    zoomOnSelect: boolean;
    localGraph: boolean;
    localDepth: number;
    /** Snap entrance/camera, disable particles and settle drags instantly (spec 221). */
    reducedMotion: boolean;
  };
  forces: {
    spacing: number;
    repel: number;
    linkDistance: number;
    damping: number;
  };
};

export type GraphHostToWebviewMessage =
  | {
      type: "graph.init";
      payload: GraphContractPayload;
    }
  | {
      type: "graph.settingsRestore";
      /** `null` when nothing is saved for this workspace yet. */
      payload: { settings: unknown };
    }
  | {
      type: "graph.groupLockState";
      payload: { locked: boolean };
    }
  | {
      type: "graph.update";
      payload: GraphContractPayload;
    }
  | {
      type: "graph.activeChanged";
      payload: { activeUri: string | null };
    }
  | {
      type: "graph.error";
      payload: {
        message: string;
        recoverable: boolean;
      };
    }
  | {
      type: "graph.selectNode";
      payload: {
        nodeId: string;
      };
    };

export type GraphWebviewToHostMessage =
  | {
      type: "graph.openNote";
      payload: {
        uri: string;
      };
    }
  | {
      type: "graph.refresh";
      payload?: {
        reason?: string;
      };
    }
  | {
      type: "graph.focusNode";
      payload?: {
        nodeId?: string;
      };
    }
  | {
      type: "graph.settingsSave";
      payload: { settings: GraphViewSettings };
    }
  | {
      type: "graph.rebuildIndex";
      payload?: Record<never, never>;
    }
  | {
      type: "graph.exportImage";
      /** `data:image/png;base64,...` */
      payload: { dataUrl: string };
    }
  | {
      type: "graph.setGroupLock";
      payload: { locked: boolean };
    }
  | {
      type: "graph.jumpToLocation";
      payload: {
        workspacePath: string;
        path: string;
        lineNumber: number;
      };
    }
  | {
      type: "graph.createNote";
      payload: GraphCreateNotePayload;
    }
  | {
      type: "graph.openIssues";
    };

/** "Create note" on a missing node (spec 143): the link target, in `workspacePath`. */
export type GraphCreateNotePayload = {
  workspacePath: string;
  target: string;
};
