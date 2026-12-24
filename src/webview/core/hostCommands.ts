/**
 * Ask the extension host to run a VS Code command (RUN_HOST_COMMAND, spec 127
 * L4). Only ids on HOST_COMMAND_ALLOW_LIST type-check here, and the host
 * re-checks the list, so a webview cannot run arbitrary commands.
 */

import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import type {
  HostCommandArg,
  HostCommandId,
} from "../../shared/payloads/hostCommandPayloads";

export function runHostCommand(
  command: HostCommandId,
  args?: HostCommandArg[],
): void {
  postTypedMessage(
    MessageType.RUN_HOST_COMMAND,
    args === undefined ? { command } : { command, args },
  );
}
