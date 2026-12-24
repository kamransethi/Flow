/**
 * The AI connection setting's values (spec 129, ADR 0016). Shared by the host
 * and the Settings webview; pure, no imports.
 */

export const AI_CONNECTIONS = ["disabled", "ideAgent", "ollama"] as const;

export type AiConnection = (typeof AI_CONNECTIONS)[number];

export const AI_CONNECTION_LABELS: Record<AiConnection, string> = {
  disabled: "Disabled",
  ideAgent: "Local IDE agent",
  ollama: "Ollama-compatible endpoint",
};

/** The connection a value names, or undefined for anything else. */
export function asAiConnection(value: unknown): AiConnection | undefined {
  return typeof value === "string" &&
    (AI_CONNECTIONS as readonly string[]).includes(value)
    ? (value as AiConnection)
    : undefined;
}

const LEGACY_PROVIDERS: Record<string, AiConnection> = {
  Disabled: "disabled",
  "GitHub Copilot": "ideAgent",
  Ollama: "ollama",
};

/** Maps a legacy `llmProvider` value onto its connection. */
export function legacyProviderToConnection(
  value: unknown,
): AiConnection | undefined {
  return typeof value === "string" ? LEGACY_PROVIDERS[value] : undefined;
}

/** Which agent the host offers (`src/services/hostAgent.ts`). */
export type HostAgentKind = "vscodeChat" | "clipboard";
