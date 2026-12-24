/**
 * AI connection checks, model lists and host agent — Settings panel message
 * handlers (spec 129).
 *
 * Extracted from SettingsPanel.ts's handleSettingsMessage switch; composed
 * into SETTINGS_MESSAGE_HANDLERS there, which both the standalone Settings
 * tab and the in-editor overlay (settingsBridgeHandler) dispatch through.
 */

import { isOllamaAvailable } from "../../../features/llm/providerAvailability";
import { getProviderDescriptor } from "../../../features/llm/providerRegistry";
import { getExtensionConfig } from "../../../config/extensionConfig";
import { MessageType } from "../../../shared/messageTypes";
import type { HostToWebviewPayloadMap } from "../../../shared/messageTypes";
import {
  detectHostAgent,
  HOST_AGENT_LABELS,
} from "../../../services/hostAgent";
import type { SettingsMessageHandlers } from "../../settingsPanelState";

type Payload<T extends keyof HostToWebviewPayloadMap> = {
  type: T;
} & HostToWebviewPayloadMap[T];

export const llmSettingsHandlers: SettingsMessageHandlers = {
  [MessageType.SETTINGS_CHECK_OLLAMA]: async (_msg, panel, _context) => {
    const available = await isOllamaAvailable();
    const endpoint = getExtensionConfig().ollamaEndpoint;
    const reply: Payload<typeof MessageType.SETTINGS_OLLAMA_STATUS> = {
      type: MessageType.SETTINGS_OLLAMA_STATUS,
      available,
      endpoint,
      ...(available
        ? {}
        : {
            error: `Not reachable at ${endpoint}. Check that the server is running and the URL is correct.`,
          }),
    };
    panel.webview.postMessage(reply);
  },
  // Generic model-listing handler for every connection's Settings model
  // picker — see SettingDef type "model-select" and
  // LlmProviderDescriptor.listModels(). Adding a connection means adding one
  // descriptor in providerRegistry.ts; this case never changes.
  [MessageType.SETTINGS_FETCH_MODELS]: async (msg, panel, _context) => {
    const providerId = msg.providerId as string;
    const modelsKey = msg.modelsKey as string;
    const descriptor = getProviderDescriptor(providerId);
    const result = descriptor
      ? await descriptor.listModels(getExtensionConfig())
      : { models: [], error: `Unknown provider "${providerId}".` };
    const reply: Payload<typeof MessageType.SETTINGS_MODELS_RESULT> = {
      type: MessageType.SETTINGS_MODELS_RESULT,
      modelsKey,
      models: result.models,
      ...("labels" in result && result.labels ? { labels: result.labels } : {}),
      error: result.error,
    };
    panel.webview.postMessage(reply);
  },
  [MessageType.SETTINGS_GET_AI_HOST]: async (_msg, panel, _context) => {
    const agent = await detectHostAgent();
    const reply: Payload<typeof MessageType.SETTINGS_AI_HOST> = {
      type: MessageType.SETTINGS_AI_HOST,
      agent,
      label: HOST_AGENT_LABELS[agent],
    };
    panel.webview.postMessage(reply);
  },
};
