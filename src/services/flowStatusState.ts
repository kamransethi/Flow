/**
 * flowStatusState.ts — the state behind the four Flow status bar items and
 * the Writing view (spec 125, review 6.6).
 *
 * Each feature keeps its own service (indexer, word count, spell check,
 * update checker, logger, skill detection) and publishes a slice of
 * its state here. `features/flowStatusBar.ts` and `features/writingRows.ts`
 * render it. The store is plain data, so publishers may run before or after
 * the status bar exists; activation order does not matter.
 */

import type { InstallerState, UpdateState } from "./updateTypes";

export type GraphPhase = "disabled" | "idle" | "indexing" | "ready" | "error";

export type PipelinePhase = "planning" | "applying" | "reindexing";

/** In-flight Link Integrity Pipeline work (spec 202 FR-007). */
export interface PipelineStatus {
  phase: PipelinePhase;
  done: number;
  total: number;
}

export interface GraphStatus {
  phase: GraphPhase;
  indexDone: number;
  indexTotal: number;
  /** Notes in the wikilink index. */
  docCount: number;
  errorMessage?: string;
  /** The persisted graph is still loading (spec 172): "Building index…". */
  building?: boolean;
  /** Set while the Link Integrity Pipeline is scanning or applying fixes. */
  pipeline?: PipelineStatus;
  brokenLinks: number;
  ambiguousLinks: number;
}

export interface NoteStats {
  /** File name of the active note, e.g. `notes.md`. */
  fileName: string;
  words: number;
  characters: number;
  readingTime: number;
  /** Words in the current selection; undefined when nothing is selected. */
  selectedWords?: number;
}

/**
 * State of the bundled skill recommended for the active file (spec 159).
 * `not-applicable`: no skill recommended for it, not in a workspace folder,
 * or no skill folder configured.
 */
export type SkillSummary =
  "missing" | "outdated" | "current" | "not-applicable";

export interface WritingStatus {
  /** Undefined when no Markdown note is active. */
  note?: NoteStats;
  spellCheckEnabled: boolean;
  spellCheckLanguage: string;
  userDictionaryCount: number;
  markdownValidationEnabled: boolean;
  /** `flow-markdown` diagnostics on the active note. */
  markdownProblems: number;
  skill: SkillSummary;
  /** The recommended skill's name, e.g. `flow-markdown`; "" when not applicable. */
  skillName: string;
  /** Its sentence-case label, e.g. "Markdown skill"; "" when not applicable. */
  skillLabel: string;
}

export type LogSeverity = "none" | "warn" | "error";

export interface UpdatesStatus {
  checker: UpdateState;
  installer: InstallerState;
  logSeverity: LogSeverity;
}

export interface FlowStatusState {
  graph: GraphStatus;
  writing: WritingStatus;
  updates: UpdatesStatus;
}

export type FlowStatusSlice = keyof FlowStatusState;

function initialState(): FlowStatusState {
  return {
    graph: {
      phase: "disabled",
      indexDone: 0,
      indexTotal: 0,
      docCount: 0,
      brokenLinks: 0,
      ambiguousLinks: 0,
    },
    writing: {
      spellCheckEnabled: true,
      spellCheckLanguage: "en-US",
      userDictionaryCount: 0,
      markdownValidationEnabled: true,
      markdownProblems: 0,
      skill: "not-applicable",
      skillName: "",
      skillLabel: "",
    },
    updates: {
      checker: { state: "idle" },
      installer: { state: "idle" },
      logSeverity: "none",
    },
  };
}

type Listener = (slice: FlowStatusSlice) => void;

let state: FlowStatusState = initialState();
const listeners = new Set<Listener>();

export function getFlowStatus(): Readonly<FlowStatusState> {
  return state;
}

/** Merge `patch` into one slice and notify listeners. */
export function updateFlowStatus<K extends FlowStatusSlice>(
  slice: K,
  patch: Partial<FlowStatusState[K]>,
): void {
  state = { ...state, [slice]: { ...state[slice], ...patch } };
  for (const listener of [...listeners]) listener(slice);
}

export function onFlowStatusChange(listener: Listener): { dispose(): void } {
  listeners.add(listener);
  return { dispose: () => listeners.delete(listener) };
}

/** Test-only: back to the initial state with no listeners. */
export function resetFlowStatusForTests(): void {
  state = initialState();
  listeners.clear();
}
