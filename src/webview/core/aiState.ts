/**
 * The webview's copy of the AI switch (ADR 0016). The settings message handler
 * calls `setAiState` with the host's payload; surfaces read `getAiState` while
 * rendering and subscribe to re-render when it changes.
 */

import type { AiAvailability } from "../../shared/aiAvailability";
import type { EditorCommandRequirement } from "../../shared/editorCommandMeta";

let state: AiAvailability = { text: false, vision: false };
const listeners = new Set<(next: AiAvailability) => void>();

export function getAiState(): AiAvailability {
  return state;
}

export function setAiState(next: AiAvailability): void {
  if (next.text === state.text && next.vision === state.vision) return;
  state = { ...next };
  listeners.forEach((listener) => listener(state));
}

/** Calls `listener` on every change; returns the unsubscribe function. */
export function onAiStateChange(
  listener: (next: AiAvailability) => void,
): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** True when the provider a command `requires` is on; no requirement is always met. */
export function isRequirementMet(
  requires: EditorCommandRequirement | undefined,
): boolean {
  if (!requires) return true;
  return requires === "aiText" ? state.text : state.vision;
}
