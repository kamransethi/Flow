/**
 * RUN_HOST_COMMAND (spec 127 L4, ADR 0017): lets the editor webview run a
 * VS Code command, e.g. the Properties → Issues "Open Link health" action.
 *
 * Security: the webview is untrusted input. Only ids on
 * HOST_COMMAND_ALLOW_LIST (shared/payloads/hostCommandPayloads.ts) run, and
 * only with plain JSON scalar args; anything else is logged and ignored.
 */

import * as vscode from "vscode";
import { logWarn } from "../../core/logger";
import { toErrorMessage } from "../../shared/errorUtils";
import { MessageType } from "../../shared/messageTypes";
import {
  isAllowedHostCommand,
  isHostCommandArgList,
} from "../../shared/payloads/hostCommandPayloads";
import type { HostPlugin } from "../hostPlugin";
import type { RoutedMessage } from "../messageRouter";

const SCOPE = "[Flow][HostCommand]";

/** Validate the allow-list + scalar args and execute one VS Code command. */
export async function runAllowedHostCommand(
  command: unknown,
  args: unknown,
): Promise<void> {
  if (!isAllowedHostCommand(command)) {
    logWarn(
      SCOPE,
      `Ignored a request to run ${JSON.stringify(String(command))}: not on the allow-list.`,
    );
    return;
  }
  if (args !== undefined && !isHostCommandArgList(args)) {
    logWarn(SCOPE, `Ignored ${command}: arguments must be plain values.`);
    return;
  }
  try {
    await vscode.commands.executeCommand(command, ...(args ?? []));
  } catch (error) {
    logWarn(SCOPE, `${command} failed: ${toErrorMessage(error)}`);
  }
}

export async function handleRunHostCommand(
  message: RoutedMessage<typeof MessageType.RUN_HOST_COMMAND>,
): Promise<void> {
  // Typed for well-behaved senders, but checked as unknown: the payload
  // comes from the webview.
  await runAllowedHostCommand(message.command, message.args);
}

export const plugin: HostPlugin = {
  register(router) {
    router.register(MessageType.RUN_HOST_COMMAND, handleRunHostCommand);
  },
};
