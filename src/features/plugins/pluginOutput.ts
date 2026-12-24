/**
 * pluginOutput.ts — the subChannelName("Plugins") output channel: the log
 * surface of the long-running-operation feedback pattern
 * (harness/docs/ABSTRACTIONS.md § Long-running operations) for plugin
 * environment installs and runs.
 *
 * The status bar shows *where* an install is; this channel shows *what* it
 * did — every command run and its live stdout/stderr — so a failure is
 * diagnosable from the Output panel alone.
 */

import * as vscode from "vscode";
import {
  OPEN_OUTPUT_ACTION,
  type LongRunningOperationLog,
} from "../../core/longRunningOperation";
import { subChannelName } from "../../shared/productIdentity";

export const PLUGIN_OUTPUT_CHANNEL_NAME = subChannelName("Plugins");
export { OPEN_OUTPUT_ACTION };

let channel: vscode.OutputChannel | undefined;

/** Lazily created so command paths work without a prior activation step. */
export function getPluginOutputChannel(): vscode.OutputChannel {
  channel ??= vscode.window.createOutputChannel(PLUGIN_OUTPUT_CHANNEL_NAME);
  return channel;
}

export function appendPluginLog(line: string): void {
  getPluginOutputChannel().appendLine(line);
}

/** Writes a section header so consecutive runs are easy to tell apart. */
export function appendPluginLogHeader(title: string): void {
  const out = getPluginOutputChannel();
  out.appendLine("");
  out.appendLine(`── ${title} ──────────────────────────`);
}

/** Log sink for plugin operations; keeps the dedicated "Flow: Plugins" channel. */
export const pluginOperationLog: LongRunningOperationLog = {
  header: appendPluginLogHeader,
  line: appendPluginLog,
  error: appendPluginLog,
  show: () => getPluginOutputChannel().show(true),
};

export function disposePluginOutputChannel(): void {
  channel?.dispose();
  channel = undefined;
}

export function __resetPluginOutputChannelForTests(): void {
  channel = undefined;
}
