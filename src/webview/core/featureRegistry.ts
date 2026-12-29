/**
 * Registration API for editor features.
 * Features call registerEditorFeature() as a module-load side-effect.
 * editor.ts calls featureRegistry.initAll() once after TipTap is created.
 */

import type { Editor } from "@tiptap/core";
import type { EditorState, UIRefs, NavigationState } from "./editorState";
import type { TocPaneAnchor } from "./controllerTypes";
import type {
  SettingsHook,
  WebviewSettingsMessage,
} from "./webviewSettingsTypes";

export type FeatureVscodeApi = {
  postMessage(msg: unknown): void;
};

/** Options passed to createTocPane, assembled in editor.ts and forwarded via ctx. */
export type TocPaneInitOptions = {
  mount: HTMLElement;
  onNavigate(anchor: TocPaneAnchor): void;
  onSearch?(query: string): void;
  onSearchOptions?(opts: { regex: boolean }): void;
  onSearchResultSelect?(matchIndex: number): void;
  onGitHistoryRequest?(): void;
  onGitDiffRequest?(commitHash: string): void;
  onGitRestoreRequest?(commitHash: string): void;
  onWorkingDiffRequest?(): void;
};

export type FeatureInitContext = {
  vscode: FeatureVscodeApi;
  /**
   * Inject a partial state update into EditorState.
   * Features use this to store their controller without importing EditorState.
   */
  setState(
    update: Omit<Partial<EditorState>, "ui" | "nav"> & {
      ui?: Partial<UIRefs>;
      nav?: Partial<NavigationState>;
    },
  ): void;
  /** Returns the current TipTap editor instance (may be null before init). */
  getEditor(): Editor | null;
  /** Trigger an immediate document save (used by keyboardShortcuts). */
  immediateUpdate(): void;
  /** Options for creating the TOC pane (mount + callbacks assembled in editor.ts). */
  tocPaneOptions: TocPaneInitOptions;
};

export type EditorFeature = {
  /**
   * Called once after the TipTap editor instance is created.
   * Return a cleanup function if the feature needs to tear down on editor destroy.
   */
  onInit(editor: Editor, ctx: FeatureInitContext): (() => void) | void;
  /** Called on every settings update, including ones that arrive before onInit. */
  onSettings?: SettingsHook;
};

const _features: Array<{ name: string; feature: EditorFeature }> = [];
const _settingsListeners: Array<{ name: string; hook: SettingsHook }> = [];

/** Subscribe to settings updates; for modules that are not a feature or plugin. */
export function registerSettingsListener(
  name: string,
  hook: SettingsHook,
): void {
  _settingsListeners.push({ name, hook });
}

export function registerEditorFeature(
  name: string,
  feature: EditorFeature,
): void {
  _features.push({ name, feature });
  if (feature.onSettings) {
    registerSettingsListener(name, feature.onSettings);
  }
}

export const featureRegistry = {
  /** Fan a settings update out to every subscribed feature, plugin and listener. */
  applySettings(
    message: WebviewSettingsMessage,
    settings: EditorState["settings"],
  ): void {
    for (const { hook } of _settingsListeners) {
      hook(message, settings);
    }
  },

  /**
   * Call all registered features' onInit hooks.
   * Returns an array of cleanup functions (one per feature, no-op if void).
   */
  initAll(editor: Editor, ctx: FeatureInitContext): Array<() => void> {
    return _features.map(({ feature }) => {
      const cleanup = feature.onInit(editor, ctx);
      return cleanup ?? (() => {});
    });
  },
};
