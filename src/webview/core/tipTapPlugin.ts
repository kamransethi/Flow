/**
 * TipTapPlugin — descriptor interface for self-registering custom TipTap extensions.
 *
 * Each custom extension in src/webview/extensions/ exports a `plugin` constant
 * that implements this interface. editorExtensions.ts maps ALL_EXTENSIONS via
 * this interface instead of hard-importing each extension individually.
 */

import type { AnyExtension } from "@tiptap/core";
import type { createLowlight } from "lowlight";
import type { EditorState } from "./editorState";
import type { SettingsHook } from "./webviewSettingsTypes";

/**
 * Context provided to buildEditorExtensions from editor.ts. Declared here,
 * in the leaf module every extension imports, rather than in
 * editorExtensions.ts — that file imports every extension, so declaring the
 * type there closed an import cycle through all of them.
 */
export interface EditorExtensionContext {
  state: EditorState;
  scheduleTocPaneSelectionRefresh: () => void;
  /** Lowlight instance for syntax highlighting in CodeBlockWithUi. */
  lowlight: ReturnType<typeof createLowlight>;
}

export interface TipTapPlugin {
  /** Stable name, for debug and ordering. */
  name: string;
  /** Build the TipTap extension(s) given the editor context. */
  build(ctx: EditorExtensionContext): AnyExtension | AnyExtension[];
  /** Called on every settings update, including ones that arrive before build. */
  onSettings?: SettingsHook;
}
