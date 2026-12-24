/**
 * The saved Quick prompts the Ask AI menus list. A webview core cache so
 * `core/askAiEntries.ts` reads it without importing a feature;
 * `features/aiPromptsLoader.ts` fills it from the host.
 */

import type { QuickPromptScope } from "../../shared/quickPromptsModel";

/** A saved Quick prompt as the Ask AI menus use it. */
export interface AiPrompt {
  name: string;
  /** The instruction sent to the model. */
  prompt: string;
  scope: QuickPromptScope;
  /** Codicon name; absent uses the menu's default. */
  icon?: string;
}

let cachedPrompts: AiPrompt[] = [];

/** Narrows one host entry; drops entries without a name, a scope, or turned off. */
function toAiPrompt(raw: unknown): AiPrompt | null {
  if (!raw || typeof raw !== "object") return null;
  const entry = raw as Record<string, unknown>;
  if (entry.enabled === false) return null;
  const name =
    typeof entry.name === "string"
      ? entry.name
      : typeof entry.label === "string"
        ? entry.label
        : "";
  const scope = entry.scope;
  if (!name || (scope !== "document" && scope !== "selection")) return null;
  return {
    name,
    prompt: typeof entry.prompt === "string" ? entry.prompt : "",
    scope,
    ...(typeof entry.icon === "string" && entry.icon
      ? { icon: entry.icon }
      : {}),
  };
}

export function getCachedAiPrompts(): readonly AiPrompt[] {
  return cachedPrompts;
}

/** Replaces the cache with the host's prompt list. */
export function setCachedAiPrompts(prompts: readonly unknown[]): void {
  cachedPrompts = prompts
    .map(toAiPrompt)
    .filter((p): p is AiPrompt => p !== null);
}
