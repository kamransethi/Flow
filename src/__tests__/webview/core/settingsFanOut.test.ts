/** @jest-environment jsdom */
import * as fs from "fs";
import * as path from "path";
import { applyWebviewSettings } from "../../../webview/webviewSettings";
import { createEditorState } from "../../../webview/core/editorState";
import {
  registerEditorFeature,
  registerSettingsListener,
} from "../../../webview/core/featureRegistry";
import type { Editor } from "@tiptap/core";
import type { WebviewSettingsMessage } from "../../../webview/core/webviewSettingsTypes";

const deps = { scheduleTocPaneSelectionRefresh: jest.fn() };

function msg(values: Record<string, unknown>): WebviewSettingsMessage {
  return values as WebviewSettingsMessage;
}

describe("applyWebviewSettings fan-out", () => {
  it("calls onSettings of a registered feature with the message and merged settings", () => {
    const onSettings = jest.fn();
    registerEditorFeature("fanOutFeature", {
      onInit: (_editor: Editor) => undefined,
      onSettings,
    });
    const state = createEditorState();
    const message = msg({ imagePath: "assets/img" });

    applyWebviewSettings(message, state, deps);

    expect(onSettings).toHaveBeenCalledWith(message, state.settings);
    expect(state.settings.imagePath).toBe("assets/img");
  });

  it("calls a bare listener registered by name", () => {
    const listener = jest.fn();
    registerSettingsListener("fanOutListener", listener);
    const state = createEditorState();
    const message = msg({ spellCheckEnabled: true });

    applyWebviewSettings(message, state, deps);

    expect(listener).toHaveBeenCalledWith(message, state.settings);
  });

  it("runs the hub's own state writes before listeners read them", () => {
    let seen: string | undefined;
    registerSettingsListener("fanOutOrder", (_m, settings) => {
      seen = settings.mediaPath;
    });

    applyWebviewSettings(
      msg({ mediaPath: "media" }),
      createEditorState(),
      deps,
    );

    expect(seen).toBe("media");
  });
});

describe("webviewSettings.ts layering", () => {
  it("imports nothing from features/ or extensions/", () => {
    const source = fs.readFileSync(
      path.resolve(__dirname, "../../../webview/webviewSettings.ts"),
      "utf8",
    );

    expect(source).not.toMatch(/from\s+["']\.\/(features|extensions)\//);
  });
});
