/**
 * LLM message type shared between webview and extension host.
 * Kept in src/shared/ so the webview can reference it without crossing the
 * webview→features boundary.
 */
export type LlmMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | { role: "assistant"; content: string }
  | { role: "tool"; tool_use_id: string; content: string };

/**
 * Optional context hints passed from the webview when starting an agent session.
 * Provides situational awareness (selected text, document path, heading context)
 * so the agent can tailor its system prompt.
 */
export interface AgentContextHint {
  selectedText?: string;
  documentPath?: string;
  headingContext?: string;
  cursorLine?: number;
}
