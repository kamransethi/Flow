/**
 * Sets the AI connection and vision settings for a test (ADRs 0041, 0045).
 * Both default to off, so a test that exercises a real AI path must turn one
 * on. Call `jest.restoreAllMocks()` (or `.mockRestore()`) to undo.
 */

import * as extensionConfig from "../../config/extensionConfig";
import type { ExtensionConfig } from "../../config/extensionConfig";

export function setAiProviders(
  aiConnection: ExtensionConfig["aiConnection"],
  llmVisionProvider: ExtensionConfig["llmVisionProvider"] = "Disabled",
): jest.SpyInstance {
  const base = extensionConfig.getExtensionConfig();
  return jest
    .spyOn(extensionConfig, "getExtensionConfig")
    .mockReturnValue({ ...base, aiConnection, llmVisionProvider });
}
