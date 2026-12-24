import * as vscode from "vscode";
import { getExtensionConfig, SECTION } from "../../config/extensionConfig";
import type { FeatureActivator } from "../../core/featureActivator";
import { aiAvailability } from "../../shared/aiAvailability";

/** Context keys the generated Command Palette `when` clauses read (ADR 0016). */
export const AI_TEXT_CONTEXT_KEY = "flow.aiTextEnabled";
export const AI_VISION_CONTEXT_KEY = "flow.aiVisionEnabled";

function syncAiContextKeys(): void {
  const { text, vision } = aiAvailability(getExtensionConfig());
  void vscode.commands.executeCommand("setContext", AI_TEXT_CONTEXT_KEY, text);
  void vscode.commands.executeCommand(
    "setContext",
    AI_VISION_CONTEXT_KEY,
    vision,
  );
}

/** Mirrors the AI switch into context keys on activation and on change. */
export const aiContextActivator: FeatureActivator = {
  id: "ai-context",
  activate: ({ subscribe }) => {
    syncAiContextKeys();
    subscribe(
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (
          e.affectsConfiguration(`${SECTION}.aiConnection`) ||
          e.affectsConfiguration(`${SECTION}.llmProvider`) ||
          e.affectsConfiguration(`${SECTION}.llmVisionProvider`)
        ) {
          syncAiContextKeys();
        }
      }),
    );
  },
};
