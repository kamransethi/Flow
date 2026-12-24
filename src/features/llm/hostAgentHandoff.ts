/**
 * Hand-off route for one-shot text actions (spec 129, ADR 0016): kept for
 * hosts whose Local IDE agent has no `vscode.lm` model. VS Code Chat uses
 * `vscode.lm`, so in VS Code this returns false.
 *
 * @module llm/hostAgentHandoff
 */

import { getActiveDocumentUri } from "../../core/activeWebview";
import { askHostAgent } from "../../services/hostAgent";

/** True when one-shot actions must go to the host agent instead of a model. */
export async function shouldHandOffToHostAgent(): Promise<boolean> {
  return false;
}

/** Prompt for a Refine hand-off: the instruction, then the selected text. */
export function buildRefineHandoffPrompt(
  instruction: string,
  selectedText: string,
): string {
  return (
    `${instruction.trim()}\n\n` +
    `Selected text:\n"""\n${selectedText}\n"""\n\n` +
    "Reply with the revised text only. Do not edit the file unless I ask."
  );
}

/** Prompt for an Explain or follow-up hand-off. */
export function buildExplainHandoffPrompt(
  task: string,
  documentText?: string,
): string {
  const doc = documentText?.trim()
    ? `\n\nDocument:\n"""\n${documentText}\n"""`
    : "";
  return `${task.trim()}${doc}\n\nAnswer in the chat. Do not edit the file unless I ask.`;
}

/**
 * Send `prompt` (with the active document attached) to the host agent.
 * Returns the sentence to show the user. Never throws.
 */
export async function handOffToHostAgent(prompt: string): Promise<string> {
  const uri = getActiveDocumentUri();
  const result = await askHostAgent({
    prompt,
    files: uri ? [uri] : undefined,
    editable: false,
  });
  return result.message;
}
