/**
 * The SETTINGS_UPDATE payload pushed to editor webviews, and the set of
 * configuration keys whose change must re-push it.
 *
 * The watched keys are derived from the payload itself (each payload field
 * that is an `ExtensionConfig` field maps to its `SETTINGS_REGISTRY` key), so
 * adding a setting to the payload automatically makes open editors react to
 * it. Payload fields computed from other settings are listed explicitly in
 * `DERIVED_FIELD_KEYS`.
 */

import { SECTION, getExtensionConfig } from "../config/extensionConfig";
import { SETTINGS_REGISTRY } from "../config/settingsRegistry";
import {
  getImageModelDisplayName,
  getModelDisplayName,
} from "../features/llm/providerFactory";
import type { SettingsUpdatePayload } from "../shared/messageTypes";
import { aiAvailability } from "../shared/aiAvailability";

/**
 * Read all webview-related configuration settings via the typed accessor.
 *
 * The explicit `SettingsUpdatePayload` return type (spec 105) makes this
 * the compile-time check that the SETTINGS_UPDATE wire payload always
 * matches `ExtensionConfig`/`SETTINGS_REGISTRY` — adding a field to one
 * without the other fails the build here instead of silently drifting.
 */
export function buildWebviewSettingsPayload(): SettingsUpdatePayload {
  const cfg = getExtensionConfig();
  const ai = aiAvailability(cfg);
  return {
    mediaPath: cfg.mediaPath,
    mediaPathBase: cfg.mediaPathBase,
    themeOverride: cfg.theme,
    themePreset: cfg.themePreset,
    developerMode: cfg.developerMode,
    tocMaxDepth: cfg.tocMaxDepth,
    preserveHtmlComments: cfg.preserveHtmlComments,
    reviewCommentAuthor: cfg.reviewCommentAuthor,
    collapseSoftLineBreaks: cfg.collapseSoftLineBreaks,
    compressTables: cfg.compressTables,
    trimBlankLines: cfg.trimBlankLines,
    tableFullWidth: cfg.tableFullWidth,
    listIndentSpaces: cfg.listIndentSpaces,
    editorZoomLevel: cfg.editorZoomLevel,
    editorWidth: cfg.editorWidth,
    pageMarginThreshold: cfg.pageMarginThreshold,
    pageMarginWideSide: cfg.pageMarginWideSide,
    pageMarginWideTop: cfg.pageMarginWideTop,
    presentationFontSize: cfg.presentationFontSize,
    presentationPageWidthPct: cfg.presentationPageWidthPct,
    presentationDividerType: cfg.presentationDividerType,
    fontHeading: cfg.fontHeading,
    fontBody: cfg.fontBody,
    fontCode: cfg.fontCode,
    codeBlockWrap: cfg.codeBlockWrap,
    showSelectionToolbar: cfg.showSelectionToolbar,
    mermaidColorScheme: cfg.mermaidColorScheme,
    modelDisplayName: getModelDisplayName(),
    imageModelDisplayName: getImageModelDisplayName(),
    knowledgeGraphEnabled: cfg.knowledgeGraphEnabled,
    spellCheckEnabled: cfg.spellCheckEnabled,
    pasteExtractNestedTables: cfg.pasteExtractNestedTables,
    pasteAiNameExtractedTables: cfg.pasteAiNameExtractedTables,
    aiTextEnabled: ai.text,
    aiVisionEnabled: ai.vision,
    autoUpdateEnabled: cfg.autoUpdateEnabled,
  };
}

/**
 * Settings keys (without the section prefix) behind payload fields that are
 * not a plain `ExtensionConfig` read: the model display names
 * (providerFactory.ts), `aiTextEnabled`/`aiVisionEnabled` (from the AI
 * connection and vision settings, ADR 0016, 0009) and `knowledgeGraphEnabled`, which has no registry
 * entry (extensionConfig.ts reads `knowledgeGraph.enabled` directly).
 */
const DERIVED_FIELD_KEYS = [
  // The wire field is still named `themeOverride`; it carries the effective
  // `theme` mode, which also depends on the legacy `themeOverride` fallback.
  "theme",
  // aiConnection / ideAgentModel also follow their legacy keys (ADR 0016).
  "aiConnection",
  "llmProvider",
  "llmVisionProvider",
  "ideAgentModel",
  "aiModel",
  "ollamaModel",
  "ollamaImageModel",
  "knowledgeGraph.enabled",
];

/** Fully-qualified configuration keys whose change must re-push settings. */
export function getWebviewSettingKeys(): string[] {
  const fields = new Set(Object.keys(buildWebviewSettingsPayload()));
  const keys = SETTINGS_REGISTRY.filter((e) => fields.has(e.configField)).map(
    (e) => e.key,
  );
  return [...new Set([...keys, ...DERIVED_FIELD_KEYS])].map(
    (key) => `${SECTION}.${key}`,
  );
}

/** Whether a configuration change affects anything in the webview payload. */
export function affectsWebviewSettings(event: {
  affectsConfiguration(section: string): boolean;
}): boolean {
  return getWebviewSettingKeys().some((key) => event.affectsConfiguration(key));
}
