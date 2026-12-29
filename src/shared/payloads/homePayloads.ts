/**
 * Messages and snapshot types for the Flow Home sidebar webview (spec 160).
 * Spread into `MessageType` and the payload maps in
 * `src/shared/messageTypes.ts`. The snapshot is plain JSON; every click is an
 * action id the host looks up in the map built with the snapshot.
 */

export const HOME_MESSAGE_TYPES = {
  HOME_READY: "homeReady",
  HOME_RUN_ACTION: "homeRunAction",
  HOME_SET_TAB: "homeSetTab",
  HOME_DISMISS_GET_STARTED: "homeDismissGetStarted",
  HOME_FIX_ALL: "homeFixAll",
  HOME_LINK_RELATED: "homeLinkRelated",
  HOME_PICK_SCOPE: "homePickScope",
  HOME_SNAPSHOT: "homeSnapshot",
  HOME_SELECT_TAB: "homeSelectTab",
} as const;

export const HOME_TABS = ["note", "workspace", "skills", "setup"] as const;
export type HomeTab = (typeof HOME_TABS)[number];

export function isHomeTab(value: unknown): value is HomeTab {
  return (
    typeof value === "string" &&
    (HOME_TABS as readonly string[]).includes(value)
  );
}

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

export interface HomeSkillsModel {
  /** The bundled Flow skills (Markdown, Presentation). */
  skills: {
    id: "markdown" | "presentation";
    label: string;
    state: "current" | "outdated" | "missing" | "n/a";
    action?: HomeAction;
  }[];
  libraryActionId: string;
  /** Installed skills summary (Installed section). */
  installed: {
    total: number;
    workspace: HomeSkillsLocation;
    global: HomeSkillsLocation;
    /** "2 updates: demo 1.4.0, example 2.1" or null. */
    updateLine: string | null;
    updateCount: number;
    updateActionId: string;
    /** The catalog was never fetched, so updates are unknown. */
    checking: boolean;
    unmanaged: number;
    updateAllActionId: string;
  };
  /** One row per skill source; children are its action rows. */
  sources: HomeRow[];
  addSourceActionId: string;
  refreshActionId: string;
  /** Epoch ms of the last catalog fetch; null when never fetched. */
  fetchedAt: number | null;
  /** Restricted Mode is hiding sources the workspace defines. */
  restricted: boolean;
  /** A bundled skill is missing or outdated. */
  attention: boolean;
}

export interface HomeSkillsLocation {
  count: number;
  /** First skill folder of this location, e.g. `.opencode/skills`. */
  label: string;
  actionId: string;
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

export interface HomeFooter {
  tone: "ok" | "warn" | "danger";
  text: string;
  services: string[];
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

export interface HomeSnapshot {
  tab: HomeTab;
  hasFolder: boolean;
  note: HomeNoteModel;
  workspace: HomeWorkspaceModel | null;
  share: HomeShareModel | null;
  skills: HomeSkillsModel;
  setup: HomeSetupModel;
  footer: HomeFooter;
  badges: {
    note: number;
    workspace: number;
    skillsDot: boolean;
    setupDot: boolean;
  };
  settingsActionId: string;
  showLogActionId: string;
  searchActionId: string;
}

export type HomeWebviewToHostPayloads = {
  [HOME_MESSAGE_TYPES.HOME_READY]: Record<string, never>;
  [HOME_MESSAGE_TYPES.HOME_RUN_ACTION]: {
    actionId: string;
    commitMessage?: string;
  };
  [HOME_MESSAGE_TYPES.HOME_SET_TAB]: { tab: HomeTab };
  [HOME_MESSAGE_TYPES.HOME_DISMISS_GET_STARTED]: Record<string, never>;
  [HOME_MESSAGE_TYPES.HOME_FIX_ALL]: { group: "broken" | "ambiguous" };
  [HOME_MESSAGE_TYPES.HOME_LINK_RELATED]: {
    workspacePath: string;
    path: string;
  };
  [HOME_MESSAGE_TYPES.HOME_PICK_SCOPE]: Record<string, never>;
};

export type HomeHostToWebviewPayloads = {
  [HOME_MESSAGE_TYPES.HOME_SNAPSHOT]: { snapshot: HomeSnapshot };
  [HOME_MESSAGE_TYPES.HOME_SELECT_TAB]: { tab: HomeTab };
};
