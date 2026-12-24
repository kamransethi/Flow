/**
 * Settings page types. Kept separate from settingsPageDefs.ts (which imports
 * every page) so the page files can import these types without an import
 * cycle back through the barrel.
 */

export interface SettingDef {
  key: string;
  label: string;
  description: string;
  type:
    | "select"
    | "toggle"
    | "text"
    | "number"
    | "slider"
    | "path"
    | "checkable-text"
    | "readonly"
    | "action"
    | "secret"
    | "model-select";
  options?: { value: string; label: string }[];
  default?: unknown;
  min?: number;
  max?: number;
  step?: number;
  /**
   * For type="slider": named shortcuts shown as a segmented control above the
   * slider. Picking one writes `value`; `from` makes it also match every stored
   * value at or above it (so "Full" covers the old 1920 default). A stored
   * value matching none shows "Custom" (spec 144).
   */
  presets?: { value: number; label: string; from?: number }[];
  placeholder?: string;
  pathType?: "file" | "folder";
  filters?: Record<string, string[]>;
  conditionalOn?: { key: string; value: unknown };
  hideBrowse?: boolean;
  defaultPath?: string;
  actionLabel?: string;
  actionType?: string;
  /** For type="secret": the VS Code SecretStorage key to read/write. */
  secretKey?: string;
  /**
   * For type="model-select": the provider id sent with
   * MessageType.SETTINGS_FETCH_MODELS (an AI connection id, "ideAgent" |
   * "ollama"; spec 129).
   */
  providerId?: string;
  /** For type="model-select": label of a first option storing "" (e.g. "Host default"). */
  emptyOptionLabel?: string;
  /**
   * For type="model-select": settings state key caching the fetched model
   * list (e.g. "_ideAgentModels"); `${modelsKey}Labels` holds display labels. Fields that share a provider's model list
   * (like ollamaModel/ollamaImageModel) can share a modelsKey.
   */
  modelsKey?: string;
  /** Extra words search matches besides label, description and key. */
  keywords?: string[];
  /**
   * A provider the setting needs (ADR 0016). While it is Disabled the row is
   * disabled and shows `disabledReason`. Only toggles support it today.
   */
  requires?: "aiText" | "aiVision";
  /** Why the row is disabled while `requires` is unmet. */
  disabledReason?: string;
  /**
   * For type="text" (UX review S-14): `url` validates an http(s) URL on blur
   * and writes only a valid or cleared value; `list` edits a comma-separated
   * string as chips (stored back as "a, b, c").
   */
  format?: "url" | "list";
  /** For format="list": the rule every item must meet. */
  listItem?: "fileExtension";
}

/**
 * A setting that a page renders from custom code (Integrations, MCP) rather
 * than from `groups`. Declared here so search can find and link to it.
 */
export interface SettingSearchEntryDef {
  key: string;
  label: string;
  description: string;
  /** Section heading the row sits under. */
  section: string;
  keywords?: string[];
}

export interface SettingGroup {
  title: string;
  items: SettingDef[];
  /** A page component rendered right after this group's rows. */
  section?: "knowledgeGraph" | "semanticSearch";
}

export interface PageDef {
  id: string;
  label: string;
  icon: string;
  title: string;
  description: string;
  groups: SettingGroup[];
  /** Rows rendered by a page's own component, for search. */
  extraEntries?: SettingSearchEntryDef[];
  /** Extra words that find the page itself in search. */
  keywords?: string[];
}
