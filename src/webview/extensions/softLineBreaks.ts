/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

import { registerSettingsListener } from "../core/featureRegistry";

/**
 * Controls whether `marked` treats a single newline inside a markdown
 * paragraph as a soft break (ignored, word-wrapped) or a hard break
 * (`<br>` / a `hardBreak` node). Controlled by the
 * `flow.markdown.collapseSoftLineBreaks` config.
 *
 * When collapsed, the newline character is never converted into a
 * `hardBreak` node — it stays embedded in the surrounding text node, so the
 * paragraph flows to the editor's width instead of breaking at the original
 * line, while still round-tripping byte-for-byte on save (the `\n`
 * character itself is never removed, only not rendered as a visible break).
 */
let collapseSoftLineBreaks = false;

/** The marked instance currently in use, if the editor has been built. */
let activeMarkedInstance: {
  setOptions(options: { breaks: boolean }): void;
} | null = null;

/** Called once by editorExtensions.ts after constructing its Marked instance. */
export function registerMarkedInstance(instance: {
  setOptions(options: { breaks: boolean }): void;
}): void {
  activeMarkedInstance = instance;
}

/** The `breaks` option to pass to marked, reflecting the current setting. */
export function getMarkedBreaksOption(): boolean {
  return !collapseSoftLineBreaks;
}

/** Allow editor.ts to flip the feature on/off at runtime. */
export function setCollapseSoftLineBreaks(value: boolean): void {
  collapseSoftLineBreaks = value;
  activeMarkedInstance?.setOptions({ breaks: getMarkedBreaksOption() });
}

registerSettingsListener("softLineBreaks", (message) => {
  if (typeof message.collapseSoftLineBreaks === "boolean") {
    setCollapseSoftLineBreaks(message.collapseSoftLineBreaks);
  }
});
