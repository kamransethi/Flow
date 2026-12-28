/**
 * Persisted Markdown-editor view state (spec 235 P0): scroll, selection and
 * undo/redo history across webview recreation (retainContextWhenHidden off).
 *
 * Native ProseMirror history is internal, so the tracker records the document
 * and selection before each history event. On restore it replays those
 * snapshots through a fresh editor state with `closeHistory` per event, then
 * applies undo to rebuild the redo branch, leaving native undo/redo working.
 */
import type { Editor, JSONContent } from "@tiptap/core";
import { Node as ProseMirrorNode, type Schema } from "@tiptap/pm/model";
import { EditorState, Selection, type Transaction } from "@tiptap/pm/state";
import {
  closeHistory,
  isHistoryTransaction,
  redoDepth,
  undo,
  undoDepth,
} from "@tiptap/pm/history";

export interface PersistedHistorySnapshot {
  doc: JSONContent;
  selection: unknown;
}

export interface PersistedHistoryState {
  undo: PersistedHistorySnapshot[];
  redo: PersistedHistorySnapshot[];
}

export interface PersistedEditorViewState {
  scrollY?: number;
  selection?: unknown;
  history?: PersistedHistoryState;
  /** Fingerprint of the document the history snapshots belong to. */
  docFingerprint?: string;
}

export interface EditorViewStateApi {
  getState?: () => unknown;
  setState?: (state: unknown) => void;
}

export const MAX_PERSISTED_HISTORY_EVENTS = 50;
export const MAX_PERSISTED_HISTORY_BYTES = 1_500_000;

const STATE_KEY = "flowEditorView";

export function readEditorViewState(
  api: EditorViewStateApi | null,
): PersistedEditorViewState | null {
  try {
    const raw = api?.getState?.() as Record<string, unknown> | undefined;
    const value = raw?.[STATE_KEY];
    return value && typeof value === "object"
      ? (value as PersistedEditorViewState)
      : null;
  } catch {
    return null;
  }
}

export function writeEditorViewState(
  api: EditorViewStateApi | null,
  state: PersistedEditorViewState,
): void {
  if (!api?.setState) return;
  try {
    const raw = api.getState?.() as Record<string, unknown> | undefined;
    api.setState({ ...(raw ?? {}), [STATE_KEY]: state });
  } catch {
    // State persistence is best effort; editing must keep working.
  }
}

function emptyHistory(): PersistedHistoryState {
  return { undo: [], redo: [] };
}

function isSnapshot(value: unknown): value is PersistedHistorySnapshot {
  if (!value || typeof value !== "object") return false;
  const snapshot = value as { doc?: unknown; selection?: unknown };
  return !!snapshot.doc && typeof snapshot.doc === "object";
}

function sanitizeHistory(value: unknown): PersistedHistoryState {
  if (!value || typeof value !== "object") return emptyHistory();
  const raw = value as { undo?: unknown; redo?: unknown };
  const undo = Array.isArray(raw.undo)
    ? raw.undo.filter(isSnapshot).slice(-MAX_PERSISTED_HISTORY_EVENTS)
    : [];
  const redo = Array.isArray(raw.redo) ? raw.redo.filter(isSnapshot) : [];
  return { undo, redo };
}

function docFromJson(schema: Schema, json: JSONContent): ProseMirrorNode {
  return ProseMirrorNode.fromJSON(schema, json);
}

function canonicalNode(node: JSONContent): JSONContent {
  const attrs =
    node.attrs && typeof node.attrs === "object"
      ? Object.fromEntries(
          Object.entries(node.attrs).filter(
            ([key]) =>
              !(
                node.type === "heading" &&
                (key === "id" || key === "data-toc-id")
              ),
          ),
        )
      : node.attrs;
  return {
    ...node,
    ...(attrs !== undefined ? { attrs } : {}),
    ...(node.content
      ? { content: node.content.map((child) => canonicalNode(child)) }
      : {}),
  };
}

/**
 * Stable document fingerprint for history restore safety. Heading ids are
 * generated per parse, so they are excluded; all text and other attrs count.
 */
export function docFingerprint(doc: ProseMirrorNode): string {
  const text = JSON.stringify(canonicalNode(doc.toJSON() as JSONContent));
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 16777619);
    h2 = Math.imul(h2 ^ (code + 31), 2246822519);
  }
  return `${text.length}:${(h1 >>> 0).toString(36)}:${(h2 >>> 0).toString(36)}`;
}

function selectionFromJson(doc: ProseMirrorNode, json: unknown): Selection {
  if (json && typeof json === "object") {
    try {
      return Selection.fromJSON(doc, json as Record<string, unknown>);
    } catch {
      // Fall through to a valid selection for a changed document.
    }
  }
  return Selection.atStart(doc);
}

function trimHistory(history: PersistedHistoryState): void {
  if (history.undo.length > MAX_PERSISTED_HISTORY_EVENTS) {
    history.undo = history.undo.slice(-MAX_PERSISTED_HISTORY_EVENTS);
  }
  let bytes: number;
  try {
    bytes = JSON.stringify(history).length;
  } catch {
    history.undo = [];
    history.redo = [];
    return;
  }
  while (bytes > MAX_PERSISTED_HISTORY_BYTES && history.undo.length > 0) {
    history.undo.shift();
    try {
      bytes = JSON.stringify(history).length;
    } catch {
      history.undo = [];
      history.redo = [];
      return;
    }
  }
  if (bytes > MAX_PERSISTED_HISTORY_BYTES) history.redo = [];
}

function historyRedoFlag(transaction: Transaction): boolean | null {
  if (!isHistoryTransaction(transaction)) return null;
  const meta = (transaction as unknown as { meta?: Record<string, unknown> })
    .meta;
  if (!meta) return null;
  for (const value of Object.values(meta)) {
    if (!value || typeof value !== "object") continue;
    const redo = (value as { redo?: unknown }).redo;
    if (typeof redo === "boolean") return redo;
  }
  return false;
}

export function restoreEditorSelection(
  editor: Editor,
  selectionJson: unknown,
): boolean {
  if (!selectionJson || typeof selectionJson !== "object") return false;
  try {
    const selection = selectionFromJson(editor.state.doc, selectionJson);
    editor.view.dispatch(
      editor.state.tr.setSelection(selection).setMeta("addToHistory", false),
    );
    editor.commands.focus();
    return true;
  } catch {
    return false;
  }
}

export interface RestoredEditorHistory {
  applied: boolean;
  history: PersistedHistoryState;
}

export interface RestoreHistoryOptions {
  /** Selection to use for the current document while replaying. */
  currentSelection?: unknown;
}

/**
 * Rebuild native undo/redo history from persisted snapshots. Returns the
 * sanitized history that the tracker should track; empty when replay fails.
 */
export function restorePersistedHistory(
  editor: Editor,
  saved: unknown,
  options: RestoreHistoryOptions = {},
): RestoredEditorHistory {
  const history = sanitizeHistory(saved);
  if (history.undo.length === 0 && history.redo.length === 0) {
    return { applied: false, history };
  }
  const base = editor.state;
  const redoChronological = [...history.redo].reverse();
  try {
    const undoSnaps = history.undo;
    const snapshots: PersistedHistorySnapshot[] = [
      ...undoSnaps,
      {
        doc: base.doc.toJSON() as JSONContent,
        selection: options.currentSelection ?? base.selection.toJSON(),
      },
      ...redoChronological,
    ];
    const docs = snapshots.map((slot, index) =>
      index === undoSnaps.length
        ? base.doc
        : docFromJson(base.schema, slot.doc),
    );
    let state = EditorState.create({
      schema: base.schema,
      doc: docs[0],
      selection: selectionFromJson(docs[0], snapshots[0].selection),
      plugins: base.plugins,
    });
    for (let i = 1; i < docs.length; i++) {
      const tr = state.tr;
      tr.replaceWith(0, state.doc.content.size, docs[i].content);
      tr.setSelection(selectionFromJson(tr.doc, snapshots[i].selection));
      closeHistory(tr);
      state = state.apply(tr);
    }
    for (let i = 0; i < redoChronological.length; i++) {
      let next: EditorState | null = null;
      const before = state;
      const ok = undo(before, (tr) => {
        next = before.apply(tr);
      });
      if (!ok || !next) return { applied: false, history: emptyHistory() };
      state = next;
    }
    if (!state.doc.eq(base.doc)) {
      return { applied: false, history: emptyHistory() };
    }
    editor.view.updateState(state);
    return { applied: true, history };
  } catch {
    return { applied: false, history: emptyHistory() };
  }
}

export interface EditorHistoryTracker {
  getHistory(): PersistedHistoryState;
  reset(): void;
  dispose(): void;
}

const trackers = new WeakMap<Editor, EditorHistoryTracker>();

export function notifyHistoryReset(editor: Editor): void {
  trackers.get(editor)?.reset();
}

export function createEditorHistoryTracker(
  editor: Editor,
  initial: PersistedHistoryState | undefined,
  onChange: (history: PersistedHistoryState) => void,
): EditorHistoryTracker {
  const history = sanitizeHistory(initial);
  let prevDoc = editor.state.doc;
  let prevSelection = editor.state.selection;
  let prevUndo = undoDepth(editor.state);
  let disposed = false;

  const handleTransaction = ({ transaction }: { transaction: Transaction }) => {
    if (disposed) return;
    const state = editor.state;
    const newUndo = undoDepth(state);
    const newRedo = redoDepth(state);
    const redoFlag = historyRedoFlag(transaction);
    const snapshot = (): PersistedHistorySnapshot => ({
      doc: prevDoc.toJSON() as JSONContent,
      selection: prevSelection.toJSON(),
    });
    let changed = false;

    if (redoFlag !== null) {
      if (redoFlag) {
        if (history.redo.length > 0) {
          history.redo.pop();
          history.undo.push(snapshot());
          trimHistory(history);
          changed = true;
        }
      } else if (history.undo.length > 0) {
        history.undo.pop();
        history.redo.push(snapshot());
        trimHistory(history);
        changed = true;
      }
    } else if (newUndo > prevUndo || newUndo < prevUndo) {
      // A new undo event started (TipTap may apply the doc change through an
      // appended transaction, so depth is the reliable signal, not docChanged).
      history.undo.push(snapshot());
      history.redo = [];
      trimHistory(history);
      changed = true;
    } else if (history.redo.length > 0 && newRedo === 0) {
      // A normal edit on the same event clears the redo branch.
      history.redo = [];
      changed = true;
    }

    prevDoc = state.doc;
    prevSelection = state.selection;
    prevUndo = newUndo;
    if (changed) onChange(history);
  };

  const tracker: EditorHistoryTracker = {
    getHistory(): PersistedHistoryState {
      return history;
    },
    reset(): void {
      history.undo = [];
      history.redo = [];
      prevDoc = editor.state.doc;
      prevSelection = editor.state.selection;
      prevUndo = undoDepth(editor.state);
      onChange(history);
    },
    dispose(): void {
      disposed = true;
      editor.off("transaction", handleTransaction);
      trackers.delete(editor);
    },
  };

  editor.on("transaction", handleTransaction);
  trackers.set(editor, tracker);
  return tracker;
}

export interface EditorViewPersistenceOptions {
  editor: Editor;
  api: EditorViewStateApi | null;
  initial: PersistedEditorViewState | null;
  /** Flush any debounced document edit before the webview is hidden. */
  flushPendingEdit: () => void;
}

export interface EditorViewPersistence {
  /** Debounced save after selection/scroll changes. */
  schedule(): void;
  /** Save view state and history now. */
  persistNow(): void;
  /** Flush pending edit + view state when the webview hides/blurs. */
  flushOnHide(): void;
}

/**
 * Restore history/selection/scroll on a freshly initialized editor and keep
 * the webview state API updated while it is alive.
 */
export function setupEditorViewPersistence(
  options: EditorViewPersistenceOptions,
): EditorViewPersistence {
  const { editor, api, flushPendingEdit } = options;
  let saved = options.initial;
  let ready = false;
  let timer: number | null = null;
  let tracker: EditorHistoryTracker | null = null;
  let fpDoc: ProseMirrorNode | null = null;
  let fpValue = "";
  const fingerprint = (): string => {
    if (editor.state.doc !== fpDoc) {
      fpDoc = editor.state.doc;
      fpValue = docFingerprint(fpDoc);
    }
    return fpValue;
  };
  const sameDocument =
    saved?.docFingerprint === undefined ||
    saved.docFingerprint === fingerprint();

  const persistNow = (): void => {
    if (!ready) return;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    const next: PersistedEditorViewState = {
      scrollY: window.scrollY,
      selection: editor.state.selection.toJSON(),
      history: tracker?.getHistory() ?? saved?.history,
      docFingerprint: fingerprint(),
    };
    saved = next;
    writeEditorViewState(api, next);
  };

  const schedule = (): void => {
    if (!ready) return;
    if (timer !== null) clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = null;
      persistNow();
    }, 150);
  };

  const restored = restorePersistedHistory(
    editor,
    sameDocument ? saved?.history : undefined,
    { currentSelection: sameDocument ? saved?.selection : undefined },
  );
  tracker = createEditorHistoryTracker(editor, restored.history, persistNow);
  if (sameDocument) restoreEditorSelection(editor, saved?.selection);
  const restoredScrollY = saved?.scrollY;
  if (typeof restoredScrollY === "number") {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => window.scrollTo(0, restoredScrollY)),
    );
  }
  ready = true;

  const flushOnHide = (): void => {
    flushPendingEdit();
    persistNow();
  };
  window.addEventListener("pagehide", flushOnHide);
  window.addEventListener("beforeunload", flushOnHide);
  window.addEventListener("blur", flushOnHide);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushOnHide();
  });

  return { schedule, persistNow, flushOnHide };
}
