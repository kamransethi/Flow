/**
 * Settings read/write, path browsing and file opening — Settings panel message handlers.
 *
 * Extracted from SettingsPanel.ts's handleSettingsMessage switch; composed
 * into SETTINGS_MESSAGE_HANDLERS there, which both the standalone Settings
 * tab and the in-editor overlay (settingsBridgeHandler) dispatch through.
 */

import * as vscode from "vscode";
import * as path from "path";
import * as os from "os";
import { SECTION } from "../../../config/extensionConfig";
import { resolveEffectiveTheme } from "../../../config/themeSetting";
import {
  resolveAiConnection,
  resolveIdeAgentModel,
} from "../../../config/aiConnectionSetting";
import { MessageType } from "../../../shared/messageTypes";
import { toFlowThemePreset } from "../../../shared/flowThemePresets";
import type { SettingsMessageHandlers } from "../../settingsPanelState";
import { SETTINGS_PANEL_KEYS as SETTING_KEYS } from "../../../config/settingsRegistryKeys";
import {
  getSettingOverrideScopes,
  getSettingOverrideValues,
  resetSettingOverride,
} from "../../../config/settingOverrides";
import { toErrorMessage } from "../../../shared/errorUtils";
import { writeSettingAndAck } from "./settingWriteAckHandler";
import { captureProcess } from "../../../services/uvRuntime";
import { showWarningWithActions } from "../../../core/notifications";
import { postToWebview } from "../../../core/postToWebview";

/** Every panel setting's effective value plus the keys a workspace overrides. */
export function buildSettingsSnapshot(): {
  type: typeof MessageType.SETTINGS_ALL_DATA;
  settings: Record<string, unknown>;
  overrides: ReturnType<typeof getSettingOverrideScopes>;
  overrideValues: ReturnType<typeof getSettingOverrideValues>;
} {
  const cfg = vscode.workspace.getConfiguration(SECTION);
  const data: Record<string, unknown> = {};
  for (const key of SETTING_KEYS) {
    data[key] = cfg.get(key);
  }
  // Includes the legacy themeOverride fallback until the migration copy lands.
  data.theme = resolveEffectiveTheme(
    cfg.inspect?.("theme"),
    cfg.inspect?.("themeOverride"),
  );
  data.themePreset = toFlowThemePreset(data.themePreset);
  // Same for the AI connection until the llmProvider/aiModel copy lands.
  data.aiConnection = resolveAiConnection(
    cfg.inspect?.("aiConnection"),
    cfg.inspect?.("llmProvider"),
  );
  data.ideAgentModel = resolveIdeAgentModel(
    cfg.inspect?.("ideAgentModel"),
    cfg.inspect?.("aiModel"),
  );
  return {
    type: MessageType.SETTINGS_ALL_DATA,
    settings: data,
    overrides: getSettingOverrideScopes(SETTING_KEYS),
    overrideValues: getSettingOverrideValues(SETTING_KEYS),
  };
}

function bareKey(raw: unknown): string {
  const key = typeof raw === "string" ? raw : "";
  return key.startsWith(`${SECTION}.`) ? key.slice(SECTION.length + 1) : key;
}

export type GitNameResult =
  | { ok: true; name: string }
  | { ok: false; reason: "unset" | "failed"; detail?: string };

/**
 * Read `git config user.name` for `workspaceRoot` through the subprocess seam.
 * Exit 1 is "not set", not an error; anything else non-zero is a failure.
 */
export async function readGitUserName(
  workspaceRoot: string,
  run: typeof captureProcess = captureProcess,
): Promise<GitNameResult> {
  let result;
  try {
    result = await run(
      "git",
      ["-C", workspaceRoot, "config", "user.name"],
      undefined,
      {},
      5000,
    );
  } catch (err) {
    return { ok: false, reason: "failed", detail: toErrorMessage(err) };
  }
  if (result.code === 1) return { ok: false, reason: "unset" };
  if (result.code !== 0) {
    return {
      ok: false,
      reason: "failed",
      detail: (result.output || `exit code ${result.code}`).trim(),
    };
  }
  const name = result.output.trim();
  if (!name) return { ok: false, reason: "unset" };
  return { ok: true, name };
}

export const coreSettingsHandlers: SettingsMessageHandlers = {
  [MessageType.SETTINGS_GET_ALL]: async (_msg, panel, _context) => {
    panel.webview.postMessage(buildSettingsSnapshot());
  },
  [MessageType.SETTINGS_OPEN_NATIVE]: async (msg, _panel, _context) => {
    const key = bareKey(msg.key);
    if (!SETTING_KEYS.includes(key)) return;
    await vscode.commands.executeCommand(
      "workbench.action.openSettings",
      `@id:${SECTION}.${key}`,
    );
  },
  [MessageType.SETTINGS_RESET_WORKSPACE_OVERRIDE]: async (
    msg,
    panel,
    _context,
  ) => {
    const key = bareKey(msg.key);
    if (!SETTING_KEYS.includes(key)) {
      panel.webview.postMessage({
        type: MessageType.SETTINGS_UPDATE_RESULT,
        key: String(msg.key ?? ""),
        ok: false,
        error: `"${String(msg.key ?? "")}" is not a setting this panel can change.`,
      });
      return;
    }
    try {
      await resetSettingOverride(key);
      panel.webview.postMessage({
        type: MessageType.SETTINGS_UPDATE_RESULT,
        key,
        ok: true,
      });
    } catch (err) {
      panel.webview.postMessage({
        type: MessageType.SETTINGS_UPDATE_RESULT,
        key,
        ok: false,
        error: toErrorMessage(err),
      });
    }
    panel.webview.postMessage(buildSettingsSnapshot());
  },
  [MessageType.SETTINGS_USE_GIT_NAME]: async (msg, panel, _context) => {
    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!workspaceRoot) {
      void showWarningWithActions(
        "Open a workspace folder first to read git config user.name.",
      );
      return;
    }
    const rawKey = typeof msg.key === "string" ? bareKey(msg.key) : "";
    const baseKey = rawKey.endsWith(".useGitName")
      ? rawKey.slice(0, -".useGitName".length)
      : rawKey;
    const targetKey =
      baseKey === "sheet.identity" ? "sheet.identity" : "review.commentAuthor";
    const result = await readGitUserName(workspaceRoot);
    if (!result.ok) {
      void showWarningWithActions(
        result.reason === "unset"
          ? "Git has no user.name configured in this workspace; setting left unchanged."
          : `Could not read git config user.name: ${result.detail ?? "git failed"}`,
      );
      return;
    }
    await writeSettingAndAck(targetKey, result.name, SETTING_KEYS, (m) => {
      if (m.type !== MessageType.SETTINGS_UPDATE_RESULT) return undefined;
      return postToWebview(panel.webview, MessageType.SETTINGS_UPDATE_RESULT, {
        key: String(m.key ?? ""),
        ok: m.ok === true,
        ...(typeof m.error === "string" ? { error: m.error } : {}),
      });
    });
  },
  [MessageType.UPDATE_SETTING]: async (msg, panel, _context) => {
    await writeSettingAndAck(msg.key, msg.value, SETTING_KEYS, (m) =>
      panel.webview.postMessage(m),
    );
  },
  [MessageType.SETTINGS_BROWSE_PATH]: async (msg, panel, _context) => {
    const settingKey = msg.settingKey as string;
    const pathType = msg.pathType as string;
    const rawFilters = msg.filters as Record<string, string[]> | undefined;

    const options: vscode.OpenDialogOptions = {
      canSelectMany: false,
      canSelectFolders: pathType === "folder",
      canSelectFiles: pathType !== "folder",
    };

    if (rawFilters) {
      options.filters = rawFilters;
    }

    const result = await vscode.window.showOpenDialog(options);
    if (result && result[0]) {
      const selectedPath = result[0].fsPath;
      // Persist the setting
      if (SETTING_KEYS.includes(settingKey as (typeof SETTING_KEYS)[number])) {
        await writeSettingAndAck(settingKey, selectedPath, SETTING_KEYS, (m) =>
          panel.webview.postMessage(m),
        );
      }
      panel.webview.postMessage({
        type: MessageType.SETTINGS_BROWSE_PATH_RESULT,
        settingKey,
        path: selectedPath,
      });
    }
  },
  [MessageType.SETTINGS_OPEN_FILE]: async (msg, _panel, _context) => {
    const filePath = msg.filePath as string;
    const pathType = msg.pathType as string | undefined;
    if (!filePath) {
      vscode.window.showErrorMessage("No path configured");
      return;
    }
    try {
      const resolved = filePath.startsWith("~")
        ? path.join(os.homedir(), filePath.slice(1))
        : filePath;
      const uri = vscode.Uri.file(resolved);
      if (pathType === "folder") {
        await vscode.env.openExternal(uri);
      } else {
        await vscode.window.showTextDocument(uri);
      }
    } catch (error) {
      vscode.window.showErrorMessage(
        `Failed to open: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  },
};
