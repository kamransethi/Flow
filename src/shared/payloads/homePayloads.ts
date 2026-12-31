/**
 * Messages and snapshot types for the Flow Home sidebar webview (spec 160).
 * Spread into `MessageType` and the payload maps in
 * `src/shared/messageTypes.ts`. The snapshot is plain JSON; every click is an
 * action id the host looks up in the map built with the snapshot.
 */

export const HOME_MESSAGE_TYPES = {
  HOME_READY: "homeReady",
  HOME_RUN_ACTION: "homeRunAction",
  HOME_DISMISS_GET_STARTED: "homeDismissGetStarted",
  HOME_SET_STATUS: "homeSetStatus",
  HOME_UNDO_STATUS: "homeUndoStatus",
  HOME_STATUS_RESULT: "homeStatusResult",
  HOME_SNAPSHOT: "homeSnapshot",
  HOME_FOCUS_SECTION: "homeFocusSection",
} as const;

/** Sections of the stewardship cockpit (spec 267), in fixed order. */
export const HOME_SECTIONS = [
  "share",
  "inbox",
  "pipeline",
  "docs",
  "continue",
  "note",
] as const;
export type HomeSectionId = (typeof HOME_SECTIONS)[number];

/** Removed section ids still found in remembered state, mapped to a home. */
export const LEGACY_HOME_SECTIONS: Readonly<Record<string, HomeSectionId>> = {
  attention: "inbox",
  "get-started": "inbox",
  create: "docs",
  health: "inbox",
};

export function migrateLegacySection(
  value: unknown,
): HomeSectionId | undefined {
  return typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(LEGACY_HOME_SECTIONS, value)
    ? LEGACY_HOME_SECTIONS[value]
    : undefined;
}

export function isHomeSectionId(value: unknown): value is HomeSectionId {
  return (
    typeof value === "string" &&
    (HOME_SECTIONS as readonly string[]).includes(value)
  );
}

/** Legacy tab ids (pre-one-panel), kept for state migration and old command args. */
export const LEGACY_HOME_TABS = [
  "note",
  "workspace",
  "skills",
  "setup",
] as const;
export type LegacyHomeTab = (typeof LEGACY_HOME_TABS)[number];

export const HOME_ATTENTION_LIMIT = 3;
export const HOME_COMPACT_LIMIT = 5;
export const HOME_STATUS_PROPERTY = "status";
export const HOME_DOCS_LIMIT = 8;

export type HomeStatusTone =
  "neutral" | "info" | "accent" | "success" | "warning" | "danger";

export type HomeTone = "ok" | "info" | "warn" | "danger" | "muted";

export interface HomeAction {
  actionId: string;
  label: string;
  icon?: string;
  danger?: boolean;
}

export interface HomeRow {
  id: string;
  label: string;
  description?: string;
  tooltip?: string;
  /** Muted second line under the label. */
  secondary?: string;
  icon?: string;
  tone?: HomeTone;
  actionId?: string;
  /** Destructive row: red text and icon. */
  danger?: boolean;
  children?: HomeRow[];
}

export interface HomeNoteRef {
  workspacePath: string;
  path: string;
  title: string;
  actionId: string;
}

export interface HomeNeighbour extends HomeNoteRef {
  direction: "in" | "out" | "both";
  broken: boolean;
  weight: number;
}

export interface HomeProblem {
  key: string;
  kind: "broken" | "ambiguous";
  target: string;
  line: number;
  description: string;
  fixActionId: string;
  openActionId: string;
  candidates: number;
}

export interface HomeNoteModel {
  kind: "note" | "none" | "outside" | "noFolder";
  title?: string;
  folder?: string;
  tags?: string[];
  words?: number;
  selectedWords?: number;
  readingTime?: number;
  statsActionId?: string;
  graph?: {
    kind: "ok" | "off" | "indexing";
    centre?: HomeNoteRef;
    neighbours: HomeNeighbour[];
    total: number;
  };
  linkedFrom: HomeNoteRef[];
  linksTo: HomeNeighbour[];
  related: (HomeNoteRef & { linkPath: string })[];
  problems: HomeProblem[];
  placeholders: { target: string; line: number }[];
  repairAllActionId?: string;
  ignored?: boolean;
  toggles: { spell: HomeRow; dictionary: HomeRow; markdown: HomeRow };
  showInGraphActionId?: string;
  openGraphActionId: string;
  problemCount: number;
}

export interface HomeAttentionGroup {
  kind: "broken" | "ambiguous" | "orphan" | "placeholder";
  count: number;
  items: (HomeProblem & { file: string; impact: number })[] | HomeNoteRef[];
  fixAllable: number;
}

export interface HomeWorkspaceModel {
  totals: { notes: number; links: number; orphans: number } | null;
  scopeLabel: string;
  groups: HomeAttentionGroup[];
  attentionCount: number;
  rescanActionId: string;
  recent: HomeNoteRef[];
  newFromTemplateActionId?: string;
  /** Index status rows and their buttons; hidden with the tab when no folder is open. */
  index: {
    rows: HomeRow[];
    quickScanActionId: string;
    rebuildActionId: string;
  };
}

export interface HomeSetupModel {
  update?: { version: string; installActionId: string; notesActionId: string };
  getStarted?: {
    steps: {
      id: "walkthrough" | "skills";
      label: string;
      done: boolean;
      action?: HomeAction;
    }[];
    done: number;
  };
  plugins: HomeRow[];
  pluginsEmpty: boolean;
  connections: HomeRow[];
  attention: boolean;
}

export type HomeShareKind =
  | "upToDate"
  | "changes"
  | "updates"
  | "both"
  | "decision"
  | "noRepo"
  | "noRemote"
  | "noUpstream"
  | "detached"
  | "offline";

export interface HomeShareFile {
  path: string;
  title: string;
  state: "new" | "edited" | "deleted";
  actionId: string;
}

export interface HomeShareArrival {
  path: string;
  title: string;
  by?: string;
}

export interface HomeShareLast {
  by: string;
  when: string;
}

export interface HomeShareRecovery {
  kind: string;
  title: string;
  safeText: string;
  recommendedLabel: string;
  recommendedActionId: string;
  escapeLabel: string;
  escapeActionId: string;
  extraLabel?: string;
  extraActionId?: string;
}

export interface HomeShareUndo {
  canUndo: boolean;
  reason?: string;
  actionId?: string;
  restoreActionId?: string;
}

export interface HomeShareModel {
  kind: HomeShareKind;
  tone: HomeTone;
  statusText: string;
  workspaceLabel: string;
  files: HomeShareFile[];
  changesCount: number;
  updatesCount: number;
  arrivals: HomeShareArrival[];
  note?: string;
  /** Remote fetch failed / offline; true even when local changes exist. */
  offline?: boolean;
  lastShared?: HomeShareLast;
  getLatestActionId?: string;
  saveActionId?: string;
  historyActionId?: string;
  resolveActionId?: string;
  recovery?: HomeShareRecovery;
  undoLastShare?: HomeShareUndo;
  canGetLatest: boolean;
  canShare: boolean;
  getDisabledReason?: string;
  saveDisabledReason?: string;
  suggestedMessage: string;
}

export interface HomeAttentionItem {
  id: string;
  problem: string;
  actionLabel: string;
  actionId: string;
}

export interface HomeThisNote {
  title: string;
  linkedFrom: HomeNoteRef[];
  linksTo: HomeNeighbour[];
  openGraphActionId: string;
  showInGraphActionId?: string;
}

export interface HomePanelState {
  kind:
    | "noFolder"
    | "emptyFolder"
    | "restricted"
    | "outside"
    | "indexing"
    | "indexError";
  text: string;
  actionLabel?: string;
  actionId?: string;
}

export interface HomeInboxItem {
  id: string;
  kind: "comment" | "broken-link";
  problem: string;
  actionLabel: string;
  actionId: string;
}

export interface HomePipelineStatus {
  value: string;
  count: number;
  tone: HomeStatusTone;
}

export interface HomeDocRow {
  path: string;
  title: string;
  status: string | null;
  owner: string | null;
  mtimeMs: number;
  hasFrontmatter: boolean;
  openActionId: string;
}

export interface HomePipelineModel {
  workspacePath: string;
  property: typeof HOME_STATUS_PROPERTY;
  statuses: HomePipelineStatus[];
  missingCount: number;
  totalDocs: number;
  docs: HomeDocRow[];
  statusOptions: string[];
  emptyKind?: "noDocs" | "noFrontmatter" | "noStatus";
  openSheetActionId: string;
}

export interface HomeStatusResult {
  ok: boolean;
  kind: "written" | "conflict" | "error" | "unchanged" | "undone";
  message: string;
  canUndo: boolean;
  notePath?: string;
  workspacePath?: string;
}

export interface HomeLeftPanel {
  header: {
    newNoteActionId: string;
    overflow: HomeAction[];
  };
  state?: HomePanelState;
  inbox: HomeInboxItem[];
  inboxTotal: number;
  pipeline: HomePipelineModel;
  recent: HomeNoteRef[];
  thisNote?: HomeThisNote;
  /** Tier-1 Inbox count for the sidebar badge; 0 clears it. */
  badge: number;
  badgeTooltip?: string;
}

export interface HomeSnapshot {
  hasFolder: boolean;
  note: HomeNoteModel;
  workspace: HomeWorkspaceModel | null;
  share: HomeShareModel | null;
  setup: HomeSetupModel;
  left: HomeLeftPanel;
  settingsActionId: string;
  showLogActionId: string;
}

export type HomeWebviewToHostPayloads = {
  [HOME_MESSAGE_TYPES.HOME_READY]: Record<string, never>;
  [HOME_MESSAGE_TYPES.HOME_RUN_ACTION]: {
    actionId: string;
    commitMessage?: string;
  };
  [HOME_MESSAGE_TYPES.HOME_DISMISS_GET_STARTED]: Record<string, never>;
  [HOME_MESSAGE_TYPES.HOME_SET_STATUS]: {
    workspacePath: string;
    notePath: string;
    value: string;
    expectedMtime: number;
  };
  [HOME_MESSAGE_TYPES.HOME_UNDO_STATUS]: {
    workspacePath: string;
  };
};

export type HomeHostToWebviewPayloads = {
  [HOME_MESSAGE_TYPES.HOME_SNAPSHOT]: { snapshot: HomeSnapshot };
  [HOME_MESSAGE_TYPES.HOME_FOCUS_SECTION]: { section: HomeSectionId };
  [HOME_MESSAGE_TYPES.HOME_STATUS_RESULT]: HomeStatusResult;
};
