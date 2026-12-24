import * as vscode from "vscode";

/** Spell-check commands that are not part of the status bar item. */
export function registerSpellCheckCommands(
  context: vscode.ExtensionContext,
): void {
  // Open User Dictionary — opens the VS Code settings editor focused on the
  // spell-check user dictionary so the user can add/remove words directly.
  context.subscriptions.push(
    vscode.commands.registerCommand("flow.openUserDictionary", () => {
      void vscode.commands.executeCommand(
        "workbench.action.openSettings",
        "flow.spellCheck.userDictionary",
      );
    }),
  );
}
