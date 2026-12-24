/**
 * AI conversation model for the Ask AI tab.
 *
 * The tab's DOM is created and destroyed as the user switches Inspector tabs,
 * while a request keeps streaming. The conversation therefore lives here, with
 * no DOM, and the tab (aiExplainPanel.ts) redraws from it whenever it is
 * mounted.
 */

import type { Editor } from "@tiptap/core";

export interface AiTurn {
  id: number;
  role: "user" | "assistant";
  text: string;
  /** What produced an assistant turn; decides which per-turn actions show. */
  actionType: string;
  streaming: boolean;
}

export interface AiError {
  message: string;
  /** Absent when the request cannot be repeated from here. */
  retry?: () => void;
}

export interface AiQuickAction {
  label: string;
  run: () => void;
}

export interface AiFollowUp {
  /** Context badge above the input, e.g. "Clarify Document". */
  label: string;
  send: (text: string) => void;
}

export type AiPhase = "idle" | "loading" | "streaming";

export interface AiSessionState {
  title: string;
  modelName: string;
  turns: AiTurn[];
  phase: AiPhase;
  loadingLabel: string;
  error: AiError | null;
  followUp: AiFollowUp | null;
  quickActions: AiQuickAction[];
  /** Cancels the running request. */
  stop: (() => void) | null;
  editor: Editor | null;
}

/** `chunk` only changed the streaming turn's text; `structure` changed anything else. */
export type AiChange = "structure" | "chunk";

const DEFAULT_TITLE = "Ask AI";

function initial(): AiSessionState {
  return {
    title: DEFAULT_TITLE,
    modelName: "",
    turns: [],
    phase: "idle",
    loadingLabel: "",
    error: null,
    followUp: null,
    quickActions: [],
    stop: null,
    editor: null,
  };
}

let state: AiSessionState = initial();
let nextTurnId = 1;
const listeners = new Set<(change: AiChange) => void>();

function emit(change: AiChange): void {
  for (const listener of listeners) listener(change);
}

export function getAiSession(): Readonly<AiSessionState> {
  return state;
}

export function subscribeAiSession(
  listener: (change: AiChange) => void,
): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Clears the conversation but keeps what the extension configured (editor, quick actions, model). */
export function resetAiSession(): void {
  const { editor, quickActions, modelName } = state;
  state = { ...initial(), editor, quickActions, modelName };
  emit("structure");
}

export function setAiEditor(editor: Editor | null): void {
  state.editor = editor;
}

export function setAiQuickActions(actions: AiQuickAction[]): void {
  state.quickActions = actions;
  emit("structure");
}

export function setAiTitle(title: string): void {
  state.title = title;
  emit("structure");
}

export function setAiModel(modelName: string): void {
  state.modelName = modelName;
  emit("structure");
}

export function setAiStop(stop: (() => void) | null): void {
  state.stop = stop;
}

export function setAiFollowUp(followUp: AiFollowUp | null): void {
  state.followUp = followUp;
  emit("structure");
}

/** Waiting for the first chunk. */
export function showAiLoading(label: string): void {
  state.phase = "loading";
  state.loadingLabel = label;
  state.error = null;
  emit("structure");
}

export function addAiUserTurn(text: string): void {
  state.turns.push({
    id: nextTurnId++,
    role: "user",
    text,
    actionType: "",
    streaming: false,
  });
  emit("structure");
}

/** Adds an empty assistant turn that chunks stream into. */
export function startAiAssistantTurn(actionType: string): void {
  state.turns.push({
    id: nextTurnId++,
    role: "assistant",
    text: "",
    actionType,
    streaming: true,
  });
  emit("structure");
}

function streamingTurn(): AiTurn | undefined {
  return state.turns.find((turn) => turn.streaming);
}

export function streamAiText(fullText: string): void {
  const turn = streamingTurn();
  if (!turn) return;
  turn.text = fullText;
  state.phase = "streaming";
  emit("chunk");
}

/** Finishes the streaming turn with its final text. Without one, adds a finished turn. */
export function finishAiTurn(fullText: string, actionType = "summary"): void {
  const turn = streamingTurn();
  if (turn) {
    turn.text = fullText;
    turn.streaming = false;
  } else {
    state.turns.push({
      id: nextTurnId++,
      role: "assistant",
      text: fullText,
      actionType,
      streaming: false,
    });
  }
  state.phase = "idle";
  state.stop = null;
  emit("structure");
}

/**
 * Ends the request with an error. A streaming turn with no text is dropped; one
 * with partial text is kept as a finished turn.
 */
export function failAi(message: string, retry?: () => void): void {
  const turn = streamingTurn();
  if (turn) {
    if (turn.text) turn.streaming = false;
    else state.turns = state.turns.filter((t) => t !== turn);
  }
  state.phase = "idle";
  state.stop = null;
  state.error = { message, retry };
  emit("structure");
}

export function dismissAiError(): void {
  if (!state.error) return;
  state.error = null;
  emit("structure");
}
