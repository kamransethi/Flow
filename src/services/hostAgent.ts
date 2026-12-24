/**
 * HostAgent — hands a prompt to the agent of the editor Flow runs in
 * (spec 129, ADR 0016). Stateful (caches the host probe), registers nothing.
 *
 * Detection probes `vscode.commands.getCommands(true)`, never `appName`:
 * - `workbench.action.chat.open` → VS Code Chat (`{ query, isPartialQuery,
 *   attachFiles }`; hosts that predate `attachFiles` ignore it).
 * - otherwise → copy the prompt to the clipboard and say so.
 *
 * `askHostAgent` logs the adapter it used and never throws. A rejecting
 * VS Code chat command copies the prompt and shows an error with Retry and
 * Open Output (spec 140).
 */

import * as vscode from "vscode";
import { showError, showSuccessWithActions } from "../core/notifications";
import { getOutputChannel, logInfo, logWarn } from "../core/logger";
import type { HostAgentKind } from "../shared/aiConnection";
import { noteAgentHandoff, wasAgentRecentlyActive } from "./agentActivity";

export type { HostAgentKind } from "../shared/aiConnection";

export const VSCODE_CHAT_COMMAND = "workbench.action.chat.open";

const LOG_SCOPE = "[Flow][HostAgent]";

export interface HostAgentRequest {
  /** Plain-text prompt. Name files and the `flow_*` tools to use in it. */
  prompt: string;
  /** Files the agent should look at. */
  files?: vscode.Uri[];
  /** Let the user edit the prompt before it is sent (VS Code). Default false. */
  editable?: boolean;
}

export interface HostAgentResult {
  /** The adapter that handled the request in the end. */
  adapter: HostAgentKind;
  /** User-facing sentence saying where the prompt went. */
  message: string;
}

/** Human name of each agent, for Settings and messages. */
export const HOST_AGENT_LABELS: Record<HostAgentKind, string> = {
  vscodeChat: "VS Code Chat",
  clipboard: "Clipboard",
};

let detected: Promise<HostAgentKind> | undefined;

/** Forget the cached probe (tests; a host that installs an agent later). */
export function resetHostAgentCache(): void {
  detected = undefined;
}

async function probe(): Promise<HostAgentKind> {
  try {
    const ids = new Set(await vscode.commands.getCommands(true));
    if (ids.has(VSCODE_CHAT_COMMAND)) return "vscodeChat";
  } catch (err) {
    logWarn(LOG_SCOPE, `Command probe failed: ${errorText(err)}`);
  }
  return "clipboard";
}

/** Which agent this host offers. Probed once, then cached. */
export function detectHostAgent(): Promise<HostAgentKind> {
  detected ??= probe();
  return detected;
}

/**
 * Who changed `fsPath`: the host agent's name only when Flow handed it a
 * prompt or ran a write tool for that file recently (spec 153 B1); otherwise
 * null (unknown source).
 */
export async function reviewSourceName(fsPath: string): Promise<string | null> {
  if (!wasAgentRecentlyActive(fsPath)) return null;
  const kind = await detectHostAgent();
  return kind === "clipboard" ? null : HOST_AGENT_LABELS[kind];
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function withFileNames(prompt: string, files?: vscode.Uri[]): string {
  if (!files?.length) return prompt;
  const names = files.map((f) => `- ${f.fsPath}`).join("\n");
  return `${prompt}\n\nFiles:\n${names}`;
}

async function viaClipboard(
  prompt: string,
  quiet = false,
): Promise<HostAgentResult> {
  try {
    await vscode.env.clipboard.writeText(prompt);
    const message =
      "No agent chat found. The prompt is on the clipboard; paste it into your agent.";
    if (!quiet) void showSuccessWithActions(message);
    return { adapter: "clipboard", message };
  } catch (err) {
    logWarn(LOG_SCOPE, `Clipboard write failed: ${errorText(err)}`);
    return {
      adapter: "clipboard",
      message: "Could not reach an agent or the clipboard.",
    };
  }
}

async function viaVsCodeChat(req: HostAgentRequest): Promise<HostAgentResult> {
  await vscode.commands.executeCommand(VSCODE_CHAT_COMMAND, {
    query: req.prompt,
    isPartialQuery: req.editable ?? false,
    ...(req.files?.length ? { attachFiles: req.files } : {}),
  });
  return {
    adapter: "vscodeChat",
    message: req.editable
      ? "Opened in Chat. Edit the prompt and send it."
      : "Sent to Chat. Its answer appears in the Chat view.",
  };
}

/** The chat command was rejected: keep the prompt, say so, offer Retry and Open Output. */
async function chatFailed(
  req: HostAgentRequest,
  err: unknown,
): Promise<HostAgentResult> {
  const result = await viaClipboard(withFileNames(req.prompt, req.files), true);
  void showError(
    `The chat command failed (${errorText(err)}). The prompt is on the clipboard.`,
    "Couldn't open Copilot Chat",
    "Retry",
    "Open Output",
  ).then((choice) => {
    if (choice === "Retry") void askHostAgent(req);
    else if (choice === "Open Output") getOutputChannel().show();
  });
  return {
    ...result,
    message: "Couldn't open Copilot Chat. The prompt is on the clipboard.",
  };
}

/** Hand `req` to the host's agent. Logs the adapter; never throws. */
export async function askHostAgent(
  req: HostAgentRequest,
): Promise<HostAgentResult> {
  const kind = await detectHostAgent();
  // Whatever the agent does next may touch these files (spec 153 B1).
  noteAgentHandoff(req.files?.map((f) => f.fsPath));
  try {
    const result =
      kind === "vscodeChat"
        ? await viaVsCodeChat(req)
        : await viaClipboard(withFileNames(req.prompt, req.files));
    logInfo(LOG_SCOPE, `Prompt handed to ${result.adapter}.`);
    return result;
  } catch (err) {
    logWarn(
      LOG_SCOPE,
      `${kind} adapter failed, using the clipboard: ${errorText(err)}`,
    );
    if (kind === "vscodeChat") return chatFailed(req, err);
    return viaClipboard(withFileNames(req.prompt, req.files));
  }
}
