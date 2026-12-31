/**
 * Typed accessor for all `flow.*` VS Code configuration keys.
 *
 * This is the **only** file that may reference the raw string
 * `"flow"`.  Every other module must read config through
 * `getExtensionConfig()` and write through `vscode.workspace.getConfiguration(SECTION)`.
 *
 * @module config/extensionConfig
 */

import * as vscode from "vscode";
import { SETTINGS_REGISTRY } from "./settingsRegistry";
import { SETTINGS_REGISTRY_KEYS } from "./settingsRegistryKeys";
import {
  resolveEffectiveTheme,
  type InspectedSetting,
  type ThemeMode,
} from "./themeSetting";
import {
  resolveAiConnection,
  resolveIdeAgentModel,
} from "./aiConnectionSetting";
import { asAiConnection, type AiConnection } from "../shared/aiConnection";
import {
  toFlowThemePreset,
  type FlowThemePresetId,
} from "../shared/flowThemePresets";
import { logError } from "../core/logger";

/** The VS Code configuration section for this extension. */
export const SECTION = "flow";

/**
 * Strip trailing slashes from a base URL so consumers can safely
 * concatenate `${baseUrl}/rest/api/...` without producing a double slash.
 * Users may enter the URL with or without a trailing slash — both work.
 */
function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

// ── Interface ────────────────────────────────────────────────────────

export interface ExtensionConfig {
  // ── Media ────────────────────────────────────────────────────────
  mediaPath: string;
  mediaPathBase: "sameNameFolder" | "relativeToDocument" | "workspaceFolder";

  // ── Editor appearance ────────────────────────────────────────────
  /** Effective theme; resolved via `resolveEffectiveTheme` (legacy fallback). */
  theme: ThemeMode;
  /** Curated palette family; `"flow"` keeps the original Flow mappings. */
  themePreset: FlowThemePresetId;
  /** @deprecated Raw legacy value; read `theme` instead. */
  themeOverride: "light" | "dark";
  /** @deprecated Flow Home is always available; `flow.home.enabled` is ignored. */
  homeEnabled: boolean;
  /** Show Flow Home's experimental sharing surfaces and background checks. */
  homeShareEnabled: boolean;
  /** Enable the experimental Skills Library marketplace. */
  skillsMarketplaceEnabled: boolean;
  /** Flow Home sidebar theme: follow VS Code (default) or the Flow theme. */
  homePanelTheme: "vscode" | "flow";
  tocMaxDepth: number;
  editorZoomLevel: number;
  editorWidth: number;
  pageMarginThreshold: number;
  pageMarginWideSide: number;
  pageMarginWideTop: number;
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

  // ── PDF viewer ───────────────────────────────────────────────────
  pdfPreRenderPages: number;

  // ── Presentation mode (persisted across all documents & workspaces) ──
  presentationFontSize: number;
  presentationPageWidthPct: number;
  presentationDividerType: "hr" | "h1" | "h12" | "none";

  // ── Markdown behaviour ───────────────────────────────────────────
  preserveHtmlComments: boolean;
  /** Name written in new review comments; empty asks in the composer. */
  reviewCommentAuthor: string;
  /** Identity used by Flow Sheets Mine / Needs my decision presets. */
  sheetIdentity: string;
  collapseSoftLineBreaks: boolean;
  compressTables: boolean;
  trimBlankLines: boolean;
  tableFullWidth: boolean;
  listIndentSpaces: "2" | "4";
  wikilinksNewNoteLocation: "sameFolder" | "vaultRoot" | "customFolder";
  wikilinksNewNoteFolder: string;

  // ── Link Guardian ────────────────────────────────────────────────
  linkGuardianAutoFixOnRename: boolean;
  linkGuardianWarnOnDelete: boolean;
  linkGuardianHeadingRenameRepair: boolean;
  /** Gitignore-style list of notes Link Guardian leaves alone (spec 155). */
  linkGuardianIgnore: string;

  // ── Import / Paste ───────────────────────────────────────────────
  pasteExtractNestedTables: boolean;
  pasteAiNameExtractedTables: boolean;

  // ── Image / Chrome ───────────────────────────────────────────────
  chromePath: string;
  /** Save converted documents' embedded images to the media folder. */
  conversionExtractEmbeddedMedia: boolean;
  imageResizeSkipWarning: boolean;

  // ── AI / LLM ─────────────────────────────────────────────────────
  /** Effective connection; resolved via `resolveAiConnection` (legacy fallback). */
  aiConnection: AiConnection;
  /** Effective IDE agent model (id or family); "" = host default. */
  ideAgentModel: string;
  /** @deprecated Raw legacy value; read `aiConnection` instead. */
  llmProvider: "Disabled" | "GitHub Copilot" | "Ollama";
  /** @deprecated Raw legacy value; read `ideAgentModel` instead. */
  aiModel: string;
  llmVisionProvider: "Disabled" | "Ollama";
  ollamaEndpoint: string;
  ollamaModel: string;
  ollamaImageModel: string;

  // ── AI agents & Markdown syntax (spec 120) ───────────────────────
  agentMarkdownValidationEnabled: boolean;
  /** Comma-separated workspace-relative skill folders; empty hides the status bar item. */
  agentMarkdownSkillFolders: string;
  /** Custom skill sources as `[host/]owner/repo[/path][#branch]` (spec 162). */
  skillSources: string[];

  // ── Indexer ──────────────────────────────────────────────────────
  indexerEnabled: boolean;
  /** Local semantic (vector) index for agents (spec 165). */
  indexerSemanticEnabled: boolean;
  /** Index note text for full-text search (spec 172 B1; off by default). */
  indexerFullTextSearch: boolean;
  indexerIndexedFileTypes: string;
  indexerSkipHiddenFolders: boolean;
  /** @deprecated Legacy flag — superseded by `indexerEnabled`. */
  knowledgeGraphEnabled: boolean;

  // ── Developer ────────────────────────────────────────────────────
  developerMode: boolean;

  // ── Spell check ──────────────────────────────────────────────────
  spellCheckEnabled: boolean;
  spellCheckLanguage: string;
  spellCheckUserDictionary: string[];
  spellCheckIgnoreCamelCase: boolean;
  spellCheckIgnoreWordsWithDigits: boolean;
  spellCheckIgnoreAllCaps: boolean;

  // ── Auto update ──────────────────────────────────────────────────
  autoUpdateEnabled: boolean;
  autoUpdateCheckFrequency: "daily" | "weekly";
}

// ── Accessor ─────────────────────────────────────────────────────────

/**
 * Registry keys whose value needs a trailing slash stripped before use.
 */
const TRAILING_SLASH_KEYS = new Set<string>();

const RESOURCE_SCOPED_KEYS = new Set(
  SETTINGS_REGISTRY.filter((entry) => entry.scope === "resource").map(
    (entry) => entry.key,
  ),
);

/**
 * Read all extension configuration in one call.
 *
 * Always returns a fully-typed snapshot; never returns `undefined`. Values
 * and defaults are read generically from `SETTINGS_REGISTRY` — the single
 * source of truth also used to generate package.json's
 * `contributes.configuration.properties` (see `settingsRegistry.ts`) — so
 * adding a setting only requires a registry entry (plus this interface).
 */
export function getExtensionConfig(): ExtensionConfig {
  const cfg = vscode.workspace.getConfiguration(SECTION);
  // Resource-scoped keys read without a scope log a VS Code warning on every
  // read; `null` ("any resource") returns the same value silently.
  const anyResourceCfg =
    RESOURCE_SCOPED_KEYS.size > 0
      ? vscode.workspace.getConfiguration(SECTION, null)
      : cfg;
  const values: Record<string, unknown> = {};

  for (const entry of SETTINGS_REGISTRY) {
    const source = RESOURCE_SCOPED_KEYS.has(entry.key) ? anyResourceCfg : cfg;
    const value = source.get(entry.key, entry.default);
    values[entry.configField] = TRAILING_SLASH_KEYS.has(entry.key)
      ? stripTrailingSlash(value as string)
      : value;
  }

  values.theme = resolveEffectiveTheme(
    cfg.inspect?.("theme"),
    cfg.inspect?.("themeOverride"),
  );
  values.themePreset = toFlowThemePreset(values.themePreset);
  if (cfg.inspect) {
    values.aiConnection = resolveAiConnection(
      cfg.inspect("aiConnection"),
      cfg.inspect("llmProvider"),
    );
    values.ideAgentModel = resolveIdeAgentModel(
      cfg.inspect("ideAgentModel"),
      cfg.inspect("aiModel"),
    );
  } else {
    values.aiConnection = asAiConnection(values.aiConnection) ?? "disabled";
  }

  return {
    ...(values as unknown as ExtensionConfig),
    // Deprecated legacy flag, superseded by indexerEnabled — intentionally
    // not in SETTINGS_REGISTRY/package.json, kept only for backward reads.
    knowledgeGraphEnabled: cfg.get<boolean>("knowledgeGraph.enabled", false),
  };
}

// ── Scope-aware access (theme migration) ─────────────────────────────

/** `inspect()` for one registry key, exposing per-scope explicit values. */
export function inspectExtensionConfigValue(
  key: string,
): InspectedSetting | undefined {
  return vscode.workspace.getConfiguration(SECTION).inspect(key);
}

/** Write one key at an explicit scope (the registry writer is Global-only). */
export function updateExtensionConfigValueAt(
  key: string,
  value: unknown,
  target: "global" | "workspace",
): Thenable<void> {
  return vscode.workspace
    .getConfiguration(SECTION)
    .update(
      key,
      value,
      target === "global"
        ? vscode.ConfigurationTarget.Global
        : vscode.ConfigurationTarget.Workspace,
    );
}

/** `inspect()` as seen from one workspace folder's resource scope. */
export function inspectExtensionConfigValueFor(
  key: string,
  resource: vscode.Uri,
): InspectedSetting | undefined {
  return vscode.workspace.getConfiguration(SECTION, resource).inspect(key);
}

/** Removes an explicit Workspace value (`undefined` falls back to User/default). */
export function clearWorkspaceConfigValue(key: string): Thenable<void> {
  return vscode.workspace
    .getConfiguration(SECTION)
    .update(key, undefined, vscode.ConfigurationTarget.Workspace);
}

/** Removes an explicit value stored for one workspace folder. */
export function clearWorkspaceFolderConfigValue(
  key: string,
  resource: vscode.Uri,
): Thenable<void> {
  return vscode.workspace
    .getConfiguration(SECTION, resource)
    .update(key, undefined, vscode.ConfigurationTarget.WorkspaceFolder);
}

// ── Writer ───────────────────────────────────────────────────────────

/**
 * Write a single `flow.<key>` configuration value.
 *
 * Spec 105 (webview-architecture-consolidation): this is now the single
 * write path shared by both `uiHandlers.ts`'s `handleUpdateSetting` (main
 * editor webview) and `SettingsPanel.ts`'s `UPDATE_SETTING` case (settings
 * webview panel) — previously each independently called
 * `vscode.workspace.getConfiguration(SECTION).update(...)`.
 *
 * `key` may be passed either as the bare dotted key (e.g. `"theme"`,
 * matching `SETTINGS_REGISTRY`) or with the `flow.` prefix
 * still attached — both are normalized before validating against
 * `SETTINGS_REGISTRY_KEYS`. Keys not in the registry are rejected (logged,
 * not thrown — this runs inside fire-and-forget message handlers) so a typo
 * in a webview-sent key can never silently create an unregistered setting.
 */
export async function updateExtensionConfigValue(
  key: string,
  value: unknown,
): Promise<void> {
  const normalizedKey = key.startsWith(`${SECTION}.`)
    ? key.slice(SECTION.length + 1)
    : key;

  if (!(SETTINGS_REGISTRY_KEYS as readonly string[]).includes(normalizedKey)) {
    logError(
      "[Flow][Config]",
      `Refusing to update unknown setting "${key}" — not present in SETTINGS_REGISTRY.`,
      { toast: false },
    );
    return;
  }

  await vscode.workspace
    .getConfiguration(SECTION)
    .update(normalizedKey, value, vscode.ConfigurationTarget.Global);
}

// ── Change listener ───────────────────────────────────────────────────

/**
 * Register a listener that fires whenever any `flow.*`
 * configuration key changes.  The listener receives a fresh typed snapshot.
 *
 * Returns a disposable that unregisters the listener when disposed.
 */
export function onConfigChange(
  listener: (config: ExtensionConfig) => void,
): vscode.Disposable {
  return vscode.workspace.onDidChangeConfiguration((e) => {
    if (e.affectsConfiguration(SECTION)) {
      listener(getExtensionConfig());
    }
  });
}
