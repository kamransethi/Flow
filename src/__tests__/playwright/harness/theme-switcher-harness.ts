/** Playwright harness for the production editor statusbar theme switcher. */
import { createEditorStatusbar } from "../../../webview/chrome/editorStatusbar";
import { MessageType } from "../../../shared/messageTypes";
import {
  applyFlowMode,
  getFlowMode,
  getFlowTheme,
  getFlowThemePreset,
  markContentScope,
  type FlowTheme,
} from "../../../webview/shared/flowTheme";
import { openMenu } from "../../../webview/core/uiDomOverlays";
import type { FlowThemeMode } from "../../../shared/flowThemeHtml";
import type { FlowThemePresetId } from "../../../shared/flowThemePresets";
import type { FlowStatusbarSnapshot } from "../../../shared/flowStatusbar";

interface ThemeSwitcherAPI {
  setTheme(theme: FlowThemeMode, preset?: FlowThemePresetId): void;
  state(): { theme: FlowTheme; mode: FlowThemeMode; preset: FlowThemePresetId };
  openMenu(anchorSelector: string): void;
  updates: Array<{ key: string; value: unknown }>;
}

const updates: Array<{ key: string; value: unknown }> = [];
window.vscode = {
  postMessage(message: Record<string, unknown>) {
    if (message?.type === MessageType.UPDATE_SETTING) {
      updates.push({
        key: String(message.key),
        value: message.value,
      });
    }
  },
} as unknown as NonNullable<Window["vscode"]>;

const statusbar = createEditorStatusbar();
document.body.append(statusbar.el);
statusbar.update({ diagrams: 1, line: 4, column: 18 });
const paper = document.querySelector<HTMLElement>(".editor-paper");
if (paper) markContentScope(paper);

const snapshot: FlowStatusbarSnapshot = {
  items: {
    "flow.status.graph": {
      visible: true,
      text: "$(type-hierarchy) Graph",
      tooltip: "**Graph** · 12 notes indexed",
      command: { command: "flow.home.open", arguments: ["workspace"] },
    },
    "flow.status.writing": {
      visible: true,
      text: "$(pencil) 279 words",
      tooltip: "**Writing** · 279 words",
      command: { command: "flow.showDetailedStats" },
    },
  },
};
window.dispatchEvent(
  new MessageEvent("message", {
    data: { type: MessageType.FLOW_STATUS_UPDATE, snapshot },
  }),
);

const api: ThemeSwitcherAPI = {
  setTheme(theme, preset) {
    applyFlowMode(theme, preset);
  },
  state: () => ({
    theme: getFlowTheme(),
    mode: getFlowMode(),
    preset: getFlowThemePreset(),
  }),
  openMenu(anchorSelector) {
    const anchor = document.querySelector<HTMLElement>(anchorSelector);
    if (!anchor) throw new Error(`Missing anchor ${anchorSelector}`);
    openMenu(anchor, [
      { type: "item", label: "Menu item", onSelect: () => undefined },
    ]);
  },
  updates,
};
(window as unknown as { themeSwitcherAPI: ThemeSwitcherAPI }).themeSwitcherAPI =
  api;
