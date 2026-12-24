import { MessageType } from "../../shared/messageTypes";
import { setCachedAiPrompts } from "../core/aiPrompts";
import { emitExtensionEvent } from "../core/extensionEventBus";
import type { VsCodeApi } from "../utils/vscodeApi";

export {
  getCachedAiPrompts,
  setCachedAiPrompts,
  type AiPrompt,
} from "../core/aiPrompts";

export function initAiPrompts(vscode: VsCodeApi): void {
  if (vscode) {
    vscode.postMessage({ type: MessageType.GET_AI_PROMPTS });
  }

  window.handleAiPromptsResult = (prompts: unknown[]) => {
    setCachedAiPrompts(Array.isArray(prompts) ? prompts : []);
    emitExtensionEvent("aiPromptsLoaded");
  };
}

import { registerEditorFeature } from "../core/featureRegistry";

registerEditorFeature("aiPromptsLoader", {
  onInit(_editor, ctx) {
    initAiPrompts(ctx.vscode);
  },
});
