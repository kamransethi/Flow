/**
 * Settings payload types for the SETTINGS_UPDATE message.
 *
 * Purely-data type extracted from messageTypes.ts for domain co-location.
 * messageTypes.ts re-exports this for backward compat.
 */
import type { FlowThemePresetId } from "../flowThemePresets";

/** Typed shape of the SETTINGS_UPDATE payload sent from the host to the webview. */
export interface SettingsUpdatePayload {
  mediaPath: string;
  mediaPathBase: string;
  /** Wire name kept for stability; carries the `theme` setting (ADR 0004). */
  themeOverride: string;
  /** Curated palette family; `"flow"` keeps the original Flow mappings (ADR 0004). */
  themePreset: FlowThemePresetId;
  developerMode: boolean;
  tocMaxDepth: number;
  preserveHtmlComments: boolean;
  reviewCommentAuthor: string;
  collapseSoftLineBreaks: boolean;
  compressTables: boolean;
  trimBlankLines: boolean;
  tableFullWidth: boolean;
  listIndentSpaces: "2" | "4";
  editorZoomLevel: number;
  editorWidth: number;
  pageMarginThreshold: number;
  pageMarginWideSide: number;
  pageMarginWideTop: number;
  presentationFontSize: number;
  presentationPageWidthPct: number;
  presentationDividerType: "hr" | "h1" | "h12" | "none";
  fontHeading: string;
  fontBody: string;
  fontCode: string;
  codeBlockWrap: boolean;
  showSelectionToolbar: boolean;
  mermaidColorScheme:
    | "default"
    | "flow"
    | "neutral"
    | "forest"
    | "minimal"
    | "elegant"
    | "contemporary"
    | "blueprint";
  modelDisplayName: string;
  imageModelDisplayName: string;
  knowledgeGraphEnabled: boolean;
  spellCheckEnabled: boolean;
  pasteExtractNestedTables: boolean;
  pasteAiNameExtractedTables: boolean;
  /** Text AI is on: `aiConnection` is not disabled (ADR 0016, 0009, `aiAvailability`). */
  aiTextEnabled: boolean;
  /** Image AI is on: `llmVisionProvider` is not Disabled (ADR 0016). */
  aiVisionEnabled: boolean;
  /** Built-in GitHub update check; off by default because registries handle updates. */
  autoUpdateEnabled: boolean;
}
