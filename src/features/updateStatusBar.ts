/**
 * Author: Flux Software
 *
 * Status bar integration for the auto-update service.
 * Publishes UpdateChecker (detection) and AutoInstaller (silent install)
 * state to the Updates status bar item (`flow.status.updates`,
 * features/flowStatusBar.ts). The item stays visible once an update has
 * installed until the user reloads, instead of a transient toast that could
 * be missed; it is hidden while no update is available (spec 125).
 */

import type * as vscode from "vscode";
import type { UpdateChecker } from "../services/updateChecker";
import type { AutoInstaller } from "../services/autoInstaller";
import { updateFlowStatus } from "../services/flowStatusState";

export function registerUpdateStatusBar(
  checker: UpdateChecker,
  installer: AutoInstaller,
  context: vscode.ExtensionContext,
): void {
  const publish = (): void => {
    updateFlowStatus("updates", {
      checker: checker.state,
      installer: installer.state,
    });
  };

  publish();

  context.subscriptions.push(
    checker.onStateChange(publish),
    installer.onStateChange(publish),
  );
}

/** Called by the `flow.update.openReleasePage` command. */
export function handleOpenReleasePageCommand(checker: UpdateChecker): void {
  checker.openReleasePage();
}
