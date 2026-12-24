/** Shape of one `SETTINGS_REGISTRY` entry (kept apart so the registry stays within the file-size limit). */

/** VS Code configuration-schema shape for one `flow.*` setting. */
export interface SettingRegistryEntry {
  /** Dotted key without the `flow.` prefix, e.g. `"theme"`. */
  key: string;
  /** The corresponding field name on `ExtensionConfig`. */
  configField: string;
  type: "string" | "number" | "boolean" | "array";
  default: string | number | boolean | string[];
  enum?: string[];
  enumDescriptions?: string[];
  items?: { type: string };
  minimum?: number;
  maximum?: number;
  description?: string;
  markdownDescription?: string;
  /** Shown by VS Code as a strikethrough warning in Settings and settings.json. */
  deprecationMessage?: string;
  order?: number;
  /**
   * Whether this setting is exposed in the Settings webview panel.
   * `uiVisible: false` is for a setting that's declared in package.json (so
   * VS Code can persist it, e.g. for an in-editor toggle elsewhere) but has
   * no dedicated Settings-panel control. Internal, non-user-facing state
   * (e.g. dialog-remembered defaults) belongs in `context.globalState`
   * instead — see harness/docs/ABSTRACTIONS.md § Persistence: pick the mechanism deliberately — and
   * should not be a registry entry at all.
   */
  uiVisible: boolean;
  /** VS Code configuration scope, e.g. `"resource"` (user, workspace and folder). */
  scope?: "resource";
  /** Settings editor control, e.g. a multi-line text box. */
  editPresentation?: "multilineText";
}
