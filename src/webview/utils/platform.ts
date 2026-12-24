/**
 * Platform detection utilities for keyboard shortcut labels and platform-specific behavior.
 *
 * @module platform
 */
import {
  formatShortcutForPlatform,
  type EditorShortcut,
  type ShortcutPlatform,
} from "../../shared/editorCommandMeta";

/** Whether the current platform is macOS */
export const isMac: boolean = navigator.platform.toLowerCase().includes("mac");

/** Shortcut modifier symbol: '⌘' on macOS, 'Ctrl+' elsewhere */
export const modSymbol: string = isMac ? "⌘" : "Ctrl+";

/** Shortcut modifier label: 'Cmd' on macOS, 'Ctrl' elsewhere */
export const modLabel: string = isMac ? "Cmd" : "Ctrl";

/** Alt/Option modifier symbol: '⌥' on macOS, 'Alt+' elsewhere */
export const altSymbol: string = isMac ? "⌥" : "Alt+";

/** Shift modifier symbol: '⇧' on macOS, 'Shift+' elsewhere */
export const shiftSymbol: string = isMac ? "⇧" : "Shift+";

export function currentPlatform(): ShortcutPlatform {
  if (isMac) return "mac";
  return /win/i.test(navigator.platform) ? "win" : "linux";
}

/** `⌘⇧C` on macOS, `Ctrl+Shift+C` elsewhere. The one shortcut formatter. */
export function formatShortcut(
  shortcut: EditorShortcut,
  platform: ShortcutPlatform = currentPlatform(),
): string {
  return formatShortcutForPlatform(shortcut, platform);
}
