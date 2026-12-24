import * as vscode from "vscode";
import { SECTION } from "../../config/extensionConfig";

/** LLM provider commands. */
export function registerLlmCommands(context: vscode.ExtensionContext): void {
  // Register command to switch to Ollama provider
  context.subscriptions.push(
    vscode.commands.registerCommand("flow.switchToOllamaProvider", async () => {
      await vscode.workspace
        .getConfiguration(SECTION)
        .update("aiConnection", "ollama", vscode.ConfigurationTarget.Global);

      vscode.window.setStatusBarMessage(
        "$(check) Switched to Ollama provider. Try your AI feature again!",
        3000,
      );
    }),
  );
}
