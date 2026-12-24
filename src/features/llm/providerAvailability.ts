/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

import * as vscode from "vscode";
import { getExtensionConfig } from "../../config/extensionConfig";
import { getProviderDescriptor } from "./providerRegistry";
import { aiAvailability } from "../../shared/aiAvailability";

/**
 * Environment where the extension is running
 */
export type Environment = "vscode" | "cursor" | "unknown";

/**
 * Provider availability state
 */
export interface ProviderAvailability {
  copilotAvailable: boolean;
  ollamaAvailable: boolean;
  environment: Environment;
}

/**
 * Detect the current environment (VS Code, Cursor, etc.)
 */
export function detectEnvironment(): Environment {
  // Check for environment indicators
  const env = process.env;

  // Cursor IDE sets specific environment variables
  if (env.CURSOR_DIRECTORY) {
    return "cursor";
  }

  // Check vscode command line argument in process title/argv
  // Cursor runs as VS Code, so we need to detect via other means
  const appName = (vscode as any).appRoot || "";
  if (appName.toLowerCase().includes("cursor")) {
    return "cursor";
  }

  return "vscode";
}

/**
 * Check if the host offers any chat model (Local IDE agent connection).
 * Delegates to the "ideAgent" descriptor in providerRegistry.ts.
 */
export async function isCopilotAvailable(): Promise<boolean> {
  return (await getProviderDescriptor("ideAgent")?.isAvailable()) ?? false;
}

/**
 * Check if Ollama is reachable at the configured endpoint.
 * Delegates to the "Ollama" descriptor in providerRegistry.ts.
 */
export async function isOllamaAvailable(): Promise<boolean> {
  return (await getProviderDescriptor("ollama")?.isAvailable()) ?? false;
}

/** True while both provider settings are Disabled (ADR 0016). */
function bothProvidersDisabled(): boolean {
  const { text, vision } = aiAvailability(getExtensionConfig());
  return !text && !vision;
}

/**
 * Get current provider availability state
 * Checks both Copilot and Ollama, detects environment.
 * While both providers are Disabled nothing is probed (ADR 0016): no
 * Copilot model lookup, no Ollama network request.
 */
export async function getProviderAvailability(): Promise<ProviderAvailability> {
  if (bothProvidersDisabled()) {
    return {
      copilotAvailable: false,
      ollamaAvailable: false,
      environment: detectEnvironment(),
    };
  }
  const [copilotAvailable, ollamaAvailable] = await Promise.all([
    isCopilotAvailable(),
    isOllamaAvailable(),
  ]);

  return {
    copilotAvailable,
    ollamaAvailable,
    environment: detectEnvironment(),
  };
}

/**
 * Cache for provider availability to avoid excessive checks
 * Invalidates every 30 seconds
 */
let cachedAvailability: ProviderAvailability | null = null;
let cacheExpiry: number = 0;

/**
 * Get provider availability with caching (30-second TTL)
 */
export async function getProviderAvailabilityCached(): Promise<ProviderAvailability> {
  // Not cached, so turning a provider on probes straight away.
  if (bothProvidersDisabled()) return getProviderAvailability();
  const now = Date.now();
  if (cachedAvailability && now < cacheExpiry) {
    return cachedAvailability;
  }

  cachedAvailability = await getProviderAvailability();
  cacheExpiry = now + 30000; // 30-second cache
  return cachedAvailability;
}

/**
 * Invalidate the provider availability cache
 */
export function invalidateProviderCache(): void {
  cachedAvailability = null;
  cacheExpiry = 0;
}

const DEFAULT_COPILOT_UNAVAILABLE_MSG =
  "No chat model is available in this editor. Sign in to GitHub Copilot, or choose the Ollama-compatible endpoint in Settings → AI.";
const DEFAULT_OLLAMA_UNAVAILABLE_MSG =
  "Ollama is not reachable. Please ensure Ollama is running at the configured endpoint.";

/**
 * Check provider availability and post a failure message if the selected
 * provider is unavailable. Returns true if the provider is ready to use.
 *
 * @param extraFields  Extra fields merged into the error postMessage payload
 *                     (e.g. `{ from, to }` for refine, `{ action }` for image ask).
 * @param copilotMessage  Optional override for the Copilot unavailable error message.
 */
export async function assertProviderAvailable(
  webview: vscode.Webview,
  failMessageType: string,
  extraFields?: Record<string, unknown>,
  copilotMessage?: string,
): Promise<boolean> {
  const availability = await getProviderAvailabilityCached();
  const selectedProvider = getExtensionConfig().aiConnection;

  if (selectedProvider === "ideAgent" && !availability.copilotAvailable) {
    void webview.postMessage({
      type: failMessageType,
      success: false,
      error: copilotMessage ?? DEFAULT_COPILOT_UNAVAILABLE_MSG,
      ...extraFields,
    });
    return false;
  }

  if (selectedProvider === "ollama" && !availability.ollamaAvailable) {
    void webview.postMessage({
      type: failMessageType,
      success: false,
      error: DEFAULT_OLLAMA_UNAVAILABLE_MSG,
      ...extraFields,
    });
    return false;
  }

  return true;
}
