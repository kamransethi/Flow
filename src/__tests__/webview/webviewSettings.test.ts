/**
 * Spec 105 (webview-architecture-consolidation) User Story 4:
 * `applyWebviewSettings` used to write `window.imagePath`/`window.mediaPath`/
 * `window.mediaPathBase`/`window.imagePathBase`/`window.skipResizeWarning`/
 * `window.flowDeveloperMode`/`window.knowledgeGraphEnabled`/`window.modelDisplayName`/
 * `window.imageModelDisplayName`
 * directly. It now writes into `EditorState.settings.*`, the single typed
 * source of truth consumers read from (directly, or via a small mirror for
 * modules without an `EditorState` reference — see
 * `getConfiguredMediaPath`/`getConfiguredMediaPathBase`/`getConfiguredImagePath`
 * in `confirmation.ts`).
 */
import { applyWebviewSettings } from "../../webview/webviewSettings";
import { createEditorState } from "../../webview/core/editorState";
import {
  getConfiguredMediaPath,
  getConfiguredMediaPathBase,
  getConfiguredImagePath,
  setConfiguredMediaSettings,
} from "../../webview/features/image/confirmation";
import type { SettingsUpdatePayload } from "../../shared/messageTypes";
import {
  getAiState,
  onAiStateChange,
  setAiState,
} from "../../webview/core/aiState";
import {
  applyListIndentSpaces,
  getListIndentSize,
} from "../../webview/utils/listIndentation";
import type { EditorState } from "../../webview/core/editorState";

function makeDeps() {
  return {
    scheduleTocPaneSelectionRefresh: jest.fn(),
  };
}

function makeMessage(
  overrides: Record<string, unknown>,
): SettingsUpdatePayload & Record<string, unknown> {
  return overrides as SettingsUpdatePayload & Record<string, unknown>;
}

describe("applyWebviewSettings — EditorState.settings (spec 105 US4)", () => {
  afterEach(() => {
    setConfiguredMediaSettings({});
    delete document.body.dataset.autoUpdateEnabled;
    for (const prop of ["--font-heading", "--font-sans", "--font-mono"]) {
      document.documentElement.style.removeProperty(prop);
      document.body.style.removeProperty(prop);
    }
  });

  it("mirrors autoUpdateEnabled onto body data-auto-update-enabled", () => {
    const state = createEditorState();
    applyWebviewSettings(
      makeMessage({ autoUpdateEnabled: true }),
      state,
      makeDeps(),
    );
    expect(document.body.dataset.autoUpdateEnabled).toBe("true");
    applyWebviewSettings(
      makeMessage({ autoUpdateEnabled: false }),
      state,
      makeDeps(),
    );
    expect(document.body.dataset.autoUpdateEnabled).toBe("false");
  });

  it("writes imagePath/mediaPath/mediaPathBase/imagePathBase into state.settings", () => {
    const state = createEditorState();
    applyWebviewSettings(
      makeMessage({
        imagePath: "assets/img",
        mediaPath: "media",
        mediaPathBase: "workspaceFolder",
        imagePathBase: "sameNameFolder",
      }),
      state,
      makeDeps(),
    );

    expect(state.settings.imagePath).toBe("assets/img");
    expect(state.settings.mediaPath).toBe("media");
    expect(state.settings.mediaPathBase).toBe("workspaceFolder");
    expect(state.settings.imagePathBase).toBe("sameNameFolder");
  });

  it("mirrors imagePath/mediaPath/mediaPathBase into confirmation.ts's configured-settings accessors", () => {
    const state = createEditorState();
    applyWebviewSettings(
      makeMessage({
        imagePath: "assets/img",
        mediaPath: "media",
        mediaPathBase: "workspaceFolder",
      }),
      state,
      makeDeps(),
    );

    expect(getConfiguredImagePath()).toBe("assets/img");
    expect(getConfiguredMediaPath()).toBe("media");
    expect(getConfiguredMediaPathBase()).toBe("workspaceFolder");
  });

  it("writes skipResizeWarning and developerMode into state.settings", () => {
    const state = createEditorState();
    applyWebviewSettings(
      makeMessage({ skipResizeWarning: true, developerMode: false }),
      state,
      makeDeps(),
    );

    expect(state.settings.skipResizeWarning).toBe(true);
    expect(state.settings.developerMode).toBe(false);
  });

  it("writes knowledgeGraphEnabled into state.settings", () => {
    const state = createEditorState();
    applyWebviewSettings(
      makeMessage({ knowledgeGraphEnabled: true }),
      state,
      makeDeps(),
    );

    expect(state.settings.knowledgeGraphEnabled).toBe(true);
  });

  it("writes modelDisplayName/imageModelDisplayName into state.settings", () => {
    const state = createEditorState();
    applyWebviewSettings(
      makeMessage({
        modelDisplayName: "GPT-4.1",
        imageModelDisplayName: "Ollama Vision",
      }),
      state,
      makeDeps(),
    );

    expect(state.settings.aiModelDisplayName).toBe("GPT-4.1");
    expect(state.settings.aiImageModelDisplayName).toBe("Ollama Vision");
  });

  it("applies font settings to BOTH html and body so the body-scoped token does not shadow the override", () => {
    // Regression: tokens.css declares --font-sans/--font-heading/--font-mono on
    // `:root` AND `body`. Writing the override only to documentElement left the
    // body-level declaration shadowing it for all descendants, so changing a
    // font in Settings never took visible effect.
    const state = createEditorState();
    applyWebviewSettings(
      makeMessage({
        fontHeading: "Cambria",
        fontBody: "Georgia",
        fontCode: "Consolas",
      }),
      state,
      makeDeps(),
    );

    const html = document.documentElement.style;
    const body = document.body.style;
    expect(html.getPropertyValue("--font-heading")).toContain("Cambria");
    expect(body.getPropertyValue("--font-heading")).toContain("Cambria");
    expect(body.getPropertyValue("--font-sans")).toContain("Georgia");
    expect(body.getPropertyValue("--font-mono")).toContain("Consolas");
  });

  it("ignores font names that are not in the known font stacks", () => {
    const state = createEditorState();
    applyWebviewSettings(
      makeMessage({ fontBody: "Comic Sans MS" }),
      state,
      makeDeps(),
    );
    expect(document.body.style.getPropertyValue("--font-sans")).toBe("");
  });

  it("leaves unspecified settings fields at their createEditorState() defaults", () => {
    const state = createEditorState();
    applyWebviewSettings(makeMessage({}), state, makeDeps());

    expect(state.settings).toEqual({
      imagePath: undefined,
      mediaPath: undefined,
      mediaPathBase: undefined,
      imagePathBase: undefined,
      skipResizeWarning: false,
      developerMode: false,
      knowledgeGraphEnabled: false,
      aiModelDisplayName: undefined,
      aiImageModelDisplayName: undefined,
      reviewCommentAuthor: "",
    });
  });
});

describe("applyWebviewSettings — theme", () => {
  afterEach(() => {
    document.documentElement.removeAttribute("data-theme");
    document.body.removeAttribute("data-theme");
  });

  it("applies themeOverride through the Flow theme", () => {
    applyWebviewSettings(
      makeMessage({ themeOverride: "dark" }),
      createEditorState(),
      makeDeps(),
    );
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(document.body.getAttribute("data-theme")).toBe("dark");
  });

  it("ignores an unknown themeOverride", () => {
    applyWebviewSettings(
      makeMessage({ themeOverride: "system" }),
      createEditorState(),
      makeDeps(),
    );
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
  });
});

describe("applyWebviewSettings — table.fullWidth and listIndentSpaces", () => {
  afterEach(() => {
    delete document.documentElement.dataset.tableFullWidth;
    applyListIndentSpaces("2");
  });

  it("toggles the table-full-width dataset attribute", () => {
    applyWebviewSettings(
      makeMessage({ tableFullWidth: true }),
      createEditorState(),
      makeDeps(),
    );
    expect(document.documentElement.dataset.tableFullWidth).toBe("enabled");

    applyWebviewSettings(
      makeMessage({ tableFullWidth: false }),
      createEditorState(),
      makeDeps(),
    );
    expect(document.documentElement.dataset.tableFullWidth).toBe("disabled");
  });

  it("updates list indent size and the open Markdown manager live", () => {
    const state = createEditorState();
    const manager = { indentSize: 2 };
    state.editor = {
      markdown: manager,
    } as unknown as NonNullable<EditorState["editor"]>;

    applyWebviewSettings(
      makeMessage({ listIndentSpaces: "4" }),
      state,
      makeDeps(),
    );

    expect(getListIndentSize()).toBe(4);
    expect(manager.indentSize).toBe(4);
  });
});

describe("applyWebviewSettings — AI switch (ADR 0016)", () => {
  afterEach(() => setAiState({ text: false, vision: false }));

  it("sets the webview AI state from the payload and notifies subscribers", () => {
    const listener = jest.fn();
    const unsubscribe = onAiStateChange(listener);
    applyWebviewSettings(
      makeMessage({ aiTextEnabled: true, aiVisionEnabled: false }),
      createEditorState(),
      makeDeps(),
    );
    expect(getAiState()).toEqual({ text: true, vision: false });
    expect(listener).toHaveBeenCalledWith({ text: true, vision: false });

    applyWebviewSettings(
      makeMessage({ aiTextEnabled: false, aiVisionEnabled: true }),
      createEditorState(),
      makeDeps(),
    );
    expect(getAiState()).toEqual({ text: false, vision: true });
    unsubscribe();
  });

  it("leaves the AI state alone for a payload without AI fields", () => {
    setAiState({ text: true, vision: true });
    applyWebviewSettings(
      makeMessage({ themeOverride: "dark" }),
      createEditorState(),
      makeDeps(),
    );
    expect(getAiState()).toEqual({ text: true, vision: true });
  });
});
