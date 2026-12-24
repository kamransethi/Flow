import * as vscode from "vscode";
import type { FeatureActivator } from "../../core/featureActivator";
import { broadcastToWebviews } from "../../core/webviewRegistry";
import { MessageType } from "../../shared/messageTypes";
import { UpdateChecker } from "../../services/updateChecker";
import { AutoInstaller } from "../../services/autoInstaller";
import type { UpdateState } from "../../services/updateTypes";
import {
  registerUpdateStatusBar,
  handleOpenReleasePageCommand,
} from "../updateStatusBar";

let globalUpdateChecker: UpdateChecker | undefined;

/** The live UpdateChecker, for webview message handlers. */
export function getUpdateChecker(): UpdateChecker | undefined {
  return globalUpdateChecker;
}

export const updatesActivator: FeatureActivator = {
  id: "updates",
  activate: ({ extensionContext: context, subscribe }) => {
    // Auto-update: check GitHub releases 60 s after load, then hourly ticks
    // that run a real check once the daily/weekly gate expires. Uses gh CLI (path-resolved) so it works inside
    // VS Code's stripped PATH environment on macOS and Windows.
    const updateChecker = new UpdateChecker(context);
    globalUpdateChecker = updateChecker;
    // AutoInstaller must subscribe to checker.onStateChange before registerUpdateStatusBar
    // reads installer.state — construction order here is load-bearing.
    const autoInstaller = new AutoInstaller(context, updateChecker);
    registerUpdateStatusBar(updateChecker, autoInstaller, context);
    subscribe(
      vscode.commands.registerCommand("flow.update.openReleasePage", () =>
        handleOpenReleasePageCommand(updateChecker),
      ),
      vscode.commands.registerCommand("flow.update.check", () =>
        updateChecker.check(/* silent= */ false),
      ),
      vscode.commands.registerCommand("flow.update.install", () =>
        updateChecker.check(/* silent= */ false),
      ),
      { dispose: () => updateChecker.dispose() },
      { dispose: () => autoInstaller.dispose() },
    );
    updateChecker.start();

    // Broadcast update state changes to all webviews
    updateChecker.onStateChange((newState: UpdateState) => {
      broadcastToWebviews({
        type: MessageType.UPDATE_STATE_CHANGED,
        state: newState,
      });
    });
  },
};
