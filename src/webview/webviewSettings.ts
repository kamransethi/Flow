/**
 * Author: Flux Software
 *
 * Licensed under the GNU Affero General Public License v3.0 (AGPL-3.0). See LICENSE file in the project root for details.
 */

import { setEditorZoom } from "./core/editorViewApi";
import { featureRegistry } from "./core/featureRegistry";
import { setDevModeFlag } from "./utils/devLog";
import { FONT_STACKS } from "./shared/fontStacks";
import type { WebviewSettingsMessage } from "./core/webviewSettingsTypes";
import {
  applyFlowMode,
  getFlowMode,
  syncMermaidSchemeScopes,
} from "./shared/flowTheme";
import { isFlowThemeMode } from "../shared/flowThemeHtml";
import { MERMAID_SCHEME_EVENT } from "./shared/mermaidScheme";
import { setAiState } from "./core/aiState";
import type { EditorState } from "./core/editorState";
import { applyListIndentSpaces } from "./utils/listIndentation";
import {
  observePageMargins,
  updatePageMarginSettings,
} from "./utils/pageMargins";

function applyFontSetting(fontName: unknown, cssProperty: string): void {
  if (typeof fontName !== "string") return;
  const stack = FONT_STACKS[fontName];
  if (stack) {
    // tokens.css declares --font-sans/--font-heading/--font-mono on BOTH
    // `:root` and `body`. A `body`-level declaration shadows an inline value on
    // `<html>` for every descendant, so overriding only documentElement never
    // reaches the editor content. Write to body as well so the override wins.
    document.documentElement.style.setProperty(cssProperty, stack);
    document.body.style.setProperty(cssProperty, stack);
  }
}

export interface WebviewSettingsDeps {
  scheduleTocPaneSelectionRefresh: () => void;
}

/** Merge plain values into EditorState; feature hooks read them afterwards. */
function applyStateSettings(
  message: WebviewSettingsMessage,
  state: EditorState,
): void {
  if (typeof message.skipResizeWarning === "boolean") {
    state.settings.skipResizeWarning = message.skipResizeWarning;
  }
  if (typeof message.imagePath === "string") {
    state.settings.imagePath = message.imagePath;
  }
  if (typeof message.mediaPath === "string") {
    state.settings.mediaPath = message.mediaPath;
  }
  if (typeof message.mediaPathBase === "string") {
    state.settings.mediaPathBase = message.mediaPathBase;
  }
  if (typeof message.imagePathBase === "string") {
    state.settings.imagePathBase = message.imagePathBase;
  }
  if (typeof message.developerMode === "boolean") {
    state.settings.developerMode = message.developerMode;
    setDevModeFlag(message.developerMode);
  }
  if (typeof message.modelDisplayName === "string") {
    state.settings.aiModelDisplayName = message.modelDisplayName;
  }
  if (typeof message.imageModelDisplayName === "string") {
    state.settings.aiImageModelDisplayName = message.imageModelDisplayName;
  }
  if (typeof message.knowledgeGraphEnabled === "boolean") {
    state.settings.knowledgeGraphEnabled = message.knowledgeGraphEnabled;
  }
  if (typeof message.compressTables === "boolean") {
    state.compressTables = message.compressTables;
  }
  if (typeof message.reviewCommentAuthor === "string") {
    state.settings.reviewCommentAuthor = message.reviewCommentAuthor;
  }
  if (typeof message.trimBlankLines === "boolean") {
    state.trimBlankLines = message.trimBlankLines;
  }
  if (typeof message.listIndentSpaces === "string") {
    applyListIndentSpaces(message.listIndentSpaces, state.editor);
  }
  if (typeof message.spellCheckEnabled === "boolean") {
    state.spellCheckEnabled = message.spellCheckEnabled;
  }
  if (typeof message.autoUpdateEnabled === "boolean") {
    document.body.dataset.autoUpdateEnabled = message.autoUpdateEnabled
      ? "true"
      : "false";
  }
}

/** Global look and feel: layout width, fonts, code-block wrap flag, theme. */
function applyAppearance(message: WebviewSettingsMessage): void {
  if (typeof message.editorWidth === "number") {
    document.documentElement.style.setProperty(
      "--md-editor-width",
      `${message.editorWidth}px`,
    );
  }

  if (
    typeof message.pageMarginThreshold === "number" ||
    typeof message.pageMarginWideSide === "number" ||
    typeof message.pageMarginWideTop === "number"
  ) {
    updatePageMarginSettings({
      threshold:
        typeof message.pageMarginThreshold === "number"
          ? message.pageMarginThreshold
          : undefined,
      side:
        typeof message.pageMarginWideSide === "number"
          ? message.pageMarginWideSide
          : undefined,
      top:
        typeof message.pageMarginWideTop === "number"
          ? message.pageMarginWideTop
          : undefined,
    });
    observePageMargins();
  }

  applyFontSetting(message.fontHeading, "--font-heading");
  applyFontSetting(message.fontBody, "--font-sans");
  applyFontSetting(message.fontCode, "--font-mono");

  if (typeof message.codeBlockWrap === "boolean") {
    document.documentElement.dataset.codeBlockWrap = message.codeBlockWrap
      ? "enabled"
      : "disabled";
  }

  if (typeof message.tableFullWidth === "boolean") {
    document.documentElement.dataset.tableFullWidth = message.tableFullWidth
      ? "enabled"
      : "disabled";
  }

  if (typeof message.mermaidColorScheme === "string") {
    const root = document.documentElement;
    if (root.dataset.mermaidColorScheme !== message.mermaidColorScheme) {
      root.dataset.mermaidColorScheme = message.mermaidColorScheme;
      syncMermaidSchemeScopes();
      window.dispatchEvent(new CustomEvent(MERMAID_SCHEME_EVENT));
    }
  }

  const nextMode = isFlowThemeMode(message.themeOverride)
    ? message.themeOverride
    : undefined;
  const nextPreset =
    typeof message.themePreset === "string" ? message.themePreset : undefined;
  if (nextMode !== undefined || nextPreset !== undefined) {
    applyFlowMode(nextMode ?? getFlowMode(), nextPreset);
  }
}

/** Navigation, selection toolbar and zoom — state the editor shell owns. */
function applyShellSettings(
  message: WebviewSettingsMessage,
  state: EditorState,
  deps: WebviewSettingsDeps,
): void {
  if (typeof message.tocMaxDepth === "number") {
    state.nav.tocMaxDepth = message.tocMaxDepth;
    deps.scheduleTocPaneSelectionRefresh();
  }

  if (typeof message.showSelectionToolbar === "boolean") {
    state.showSelectionToolbar = message.showSelectionToolbar;
    if (!state.showSelectionToolbar && state.ui.floatingFormattingBar) {
      state.ui.floatingFormattingBar.style.visibility = "hidden";
      state.ui.floatingFormattingBar.style.opacity = "0";
      state.ui.floatingFormattingBar.remove();
    }
  }

  if (typeof message.editorZoomLevel === "number") {
    setEditorZoom(message.editorZoomLevel, false);
  }
}

/**
 * The AI switch (ADR 0016). Content-only UPDATE messages carry no AI fields,
 * so the state changes only when the host sent them.
 */
function applyAiSettings(message: WebviewSettingsMessage): void {
  if (
    typeof message.aiTextEnabled !== "boolean" &&
    typeof message.aiVisionEnabled !== "boolean"
  ) {
    return;
  }
  setAiState({
    text: message.aiTextEnabled === true,
    vision: message.aiVisionEnabled === true,
  });
}

/** Apply all webview configuration settings received from the extension host. */
export function applyWebviewSettings(
  message: WebviewSettingsMessage,
  state: EditorState,
  deps: WebviewSettingsDeps,
): void {
  applyStateSettings(message, state);
  applyShellSettings(message, state, deps);
  applyAppearance(message);
  applyAiSettings(message);

  // Features and plugins own their settings; they read the merged state.settings.
  featureRegistry.applySettings(message, state.settings);
}
