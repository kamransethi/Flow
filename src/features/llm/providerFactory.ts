/**
 * Provider factory — reads VS Code settings and returns the appropriate LLM provider.
 *
 * Fresh instance per call (no caching) so setting changes take effect immediately.
 * Provider selection itself lives in `providerRegistry.ts` — this module just
 * resolves the configured id to a descriptor and delegates.
 *
 * @module llm/providerFactory
 */

import type { LlmProvider } from "./types";
import { getExtensionConfig } from "../../config/extensionConfig";
import { aiAvailability } from "../../shared/aiAvailability";
import {
  DEFAULT_LLM_PROVIDER,
  getProviderDescriptor,
} from "./providerRegistry";

export function createLlmProvider(): LlmProvider {
  const config = getExtensionConfig();
  const descriptor =
    getProviderDescriptor(config.aiConnection) ?? DEFAULT_LLM_PROVIDER;
  return descriptor.createTextProvider(config);
}

/**
 * Create an LLM provider configured for image/vision analysis.
 * Uses `llmVisionProvider` ("Ollama" → the Ollama-compatible endpoint) and
 * `ollamaImageModel` instead of `ollamaModel` (spec 129: vision is Ollama only).
 */
export function createImageLlmProvider(): LlmProvider {
  const config = getExtensionConfig();
  const descriptor =
    getProviderDescriptor(config.llmVisionProvider) ?? DEFAULT_LLM_PROVIDER;
  return descriptor.createImageProvider(config);
}

/**
 * Return the display name of the currently configured model for text tasks.
 */
export function getModelDisplayName(): string {
  const config = getExtensionConfig();
  const descriptor =
    getProviderDescriptor(config.aiConnection) ?? DEFAULT_LLM_PROVIDER;
  return `${descriptor.label} / ${descriptor.textModelName(config)}`;
}

/**
 * Return the display name of the currently configured model for image/vision tasks.
 */
export function getImageModelDisplayName(): string {
  const config = getExtensionConfig();
  const descriptor =
    getProviderDescriptor(config.llmVisionProvider) ?? DEFAULT_LLM_PROVIDER;
  return `${descriptor.label} / ${descriptor.imageModelName(config)}`;
}

/**
 * Whether image analysis is on: the Ollama-compatible endpoint connection
 * with image analysis turned on (ADR 0016).
 */
export function isVisionCapable(): boolean {
  return aiAvailability(getExtensionConfig()).vision;
}
