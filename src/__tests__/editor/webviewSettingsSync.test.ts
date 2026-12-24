import {
  affectsWebviewSettings,
  buildWebviewSettingsPayload,
  getWebviewSettingKeys,
} from "../../editor/webviewSettingsSync";
import { SETTINGS_REGISTRY } from "../../config/settingsRegistry";
import { SECTION } from "../../config/extensionConfig";
import { setAiProviders } from "../helpers/aiProviderConfig";

/** A config-change event that affects exactly one fully-qualified key. */
function changeOf(fullKey: string) {
  return { affectsConfiguration: (k: string) => k === fullKey };
}

// Regression: MarkdownEditorProvider hand-listed the settings keys that
// trigger a SETTINGS_UPDATE push. The presentation* settings (and the
// knowledge-graph and vision-provider settings) were part of the pushed
// payload but missing from that list, so changing them never reached
// already-open editors.
describe("affectsWebviewSettings", () => {
  it.each([
    "presentationFontSize",
    "presentationPageWidthPct",
    "presentationDividerType",
    "mermaidColorScheme",
    "knowledgeGraph.enabled",
    "llmVisionProvider",
    "llmProvider",
  ])("re-pushes settings when %s changes", (key) => {
    expect(affectsWebviewSettings(changeOf(`${SECTION}.${key}`))).toBe(true);
  });

  it("ignores settings the webview never receives", () => {
    expect(affectsWebviewSettings(changeOf(`${SECTION}.ollamaEndpoint`))).toBe(
      false,
    );
  });
});

describe("getWebviewSettingKeys", () => {
  it("watches the registry key of every config field in the pushed payload", () => {
    const watched = new Set(getWebviewSettingKeys());
    const payloadFields = Object.keys(buildWebviewSettingsPayload());
    for (const field of payloadFields) {
      const entry = SETTINGS_REGISTRY.find((e) => e.configField === field);
      if (!entry) continue; // derived field — covered by the explicit list
      expect(watched).toContain(`${SECTION}.${entry.key}`);
    }
  });
});

describe("AI switch in the payload (ADR 0016)", () => {
  afterEach(() => jest.restoreAllMocks());

  it("sends both flags off by default", () => {
    const payload = buildWebviewSettingsPayload();
    expect(payload.aiTextEnabled).toBe(false);
    expect(payload.aiVisionEnabled).toBe(false);
  });

  it.each([
    ["ideAgent", "Disabled", true, false],
    ["ideAgent", "Ollama", true, false],
    ["ollama", "Ollama", true, true],
    ["disabled", "Ollama", false, false],
  ] as const)(
    "connection=%s vision=%s → aiTextEnabled=%s aiVisionEnabled=%s",
    (text, vision, aiTextEnabled, aiVisionEnabled) => {
      setAiProviders(text, vision);
      expect(buildWebviewSettingsPayload()).toMatchObject({
        aiTextEnabled,
        aiVisionEnabled,
      });
    },
  );
});
