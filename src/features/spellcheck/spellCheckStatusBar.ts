/**
 * spellCheckStatusBar.ts — spell-check state for the Writing status bar item
 * (`flow.status.writing`) and the Writing view (spec 125), plus the
 * `flow.spellCheck.toggle` command (Writing view title action
 * and tooltip link), which flips `flow.spellCheck.enabled` in
 * user settings.
 */

import * as vscode from "vscode";
import {
  getExtensionConfig,
  onConfigChange,
  SECTION,
  type ExtensionConfig,
} from "../../config/extensionConfig";
import {
  updateFlowStatus,
  type WritingStatus,
} from "../../services/flowStatusState";

const COMMAND_ID = "flow.spellCheck.toggle";

/** Pure: the Writing slice for the spell-check settings. Exported for tests. */
export function computeSpellCheckStatus(
  config: Pick<
    ExtensionConfig,
    "spellCheckEnabled" | "spellCheckLanguage" | "spellCheckUserDictionary"
  >,
): Pick<
  WritingStatus,
  "spellCheckEnabled" | "spellCheckLanguage" | "userDictionaryCount"
> {
  return {
    spellCheckEnabled: config.spellCheckEnabled,
    spellCheckLanguage: config.spellCheckLanguage || "en-US",
    userDictionaryCount: config.spellCheckUserDictionary.length,
  };
}

async function handleToggle(): Promise<void> {
  const current = getExtensionConfig().spellCheckEnabled;
  await vscode.workspace
    .getConfiguration(SECTION)
    .update("spellCheck.enabled", !current, vscode.ConfigurationTarget.Global);
}

export function initializeSpellCheckStatusBar(
  context: vscode.ExtensionContext,
): void {
  updateFlowStatus("writing", computeSpellCheckStatus(getExtensionConfig()));

  context.subscriptions.push(
    vscode.commands.registerCommand(COMMAND_ID, handleToggle),
    onConfigChange((config) =>
      updateFlowStatus("writing", computeSpellCheckStatus(config)),
    ),
  );
}
