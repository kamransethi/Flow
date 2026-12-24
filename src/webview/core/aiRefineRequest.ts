/**
 * The port through which webview core asks for an AI refine of a text range
 * without importing the feature that runs it (lint:arch
 * `webview-core-inversion`). `features/aiRefineUI.ts` registers the
 * implementation when it loads; `core/askAiEntries.ts` calls through here.
 */

/** Extra context sent with a refine request. */
export type AiRefineOpts = {
  /** Instruction text from a settings-based prompt (no storage lookup). */
  promptText?: string;
  systemPromptText?: string;
  documentContent?: string;
  documentTitle?: string;
};

export type AiRefineRequester = (
  mode: string,
  selectedText: string,
  from: number,
  to: number,
  opts?: AiRefineOpts,
) => void;

let requester: AiRefineRequester | null = null;

/** Installs the refine implementation (called once by features/aiRefineUI). */
export function setAiRefineRequester(fn: AiRefineRequester): void {
  requester = fn;
}

/** Asks the registered implementation to refine `selectedText` at `from..to`. */
export function requestAiRefine(
  mode: string,
  selectedText: string,
  from: number,
  to: number,
  opts?: AiRefineOpts,
): void {
  requester?.(mode, selectedText, from, to, opts);
}
