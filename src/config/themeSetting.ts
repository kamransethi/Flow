/**
 * Pure decision logic for the `themeOverride` -> `theme` setting migration
 * (ADR 0004). No `vscode` import: callers pass in `config.inspect()` results.
 */

export type ThemeMode = "light" | "evening" | "dark";

/** The subset of `WorkspaceConfiguration.inspect()` this module reads. */
export interface InspectedSetting {
  globalValue?: unknown;
  workspaceValue?: unknown;
  workspaceFolderValue?: unknown;
}

export interface ThemeMigrationStep {
  target: "global" | "workspace";
  value: ThemeMode;
}

function asTheme(value: unknown): ThemeMode | undefined {
  return value === "light" || value === "evening" || value === "dark"
    ? value
    : undefined;
}

/** The legacy `themeOverride` key only ever held the two old modes. */
function asLegacyTheme(value: unknown): ThemeMode | undefined {
  return value === "light" || value === "dark" ? value : undefined;
}

/** Most specific explicit, valid value across scopes. */
function explicitValue(
  setting: InspectedSetting | undefined,
  as: (value: unknown) => ThemeMode | undefined = asTheme,
): ThemeMode | undefined {
  if (!setting) return undefined;
  return (
    as(setting.workspaceFolderValue) ??
    as(setting.workspaceValue) ??
    as(setting.globalValue)
  );
}

/**
 * Effective theme: `theme` if explicitly set, else legacy `themeOverride` if
 * explicitly set, else "light". The Flow theme never follows VS Code.
 */
export function resolveEffectiveTheme(
  theme: InspectedSetting | undefined,
  legacy: InspectedSetting | undefined,
): ThemeMode {
  return (
    explicitValue(theme) ?? explicitValue(legacy, asLegacyTheme) ?? "light"
  );
}

/**
 * Copy steps needed to move a legacy `themeOverride` value onto `theme` at
 * the scope it was set. Empty when `theme` is already set anywhere, which
 * makes the migration idempotent and never clobbers a user choice.
 */
export function planThemeMigration(
  theme: InspectedSetting | undefined,
  legacy: InspectedSetting | undefined,
): ThemeMigrationStep[] {
  if (explicitValue(theme) !== undefined || !legacy) return [];
  const steps: ThemeMigrationStep[] = [];
  const global = asLegacyTheme(legacy.globalValue);
  if (global) steps.push({ target: "global", value: global });
  const workspace = asLegacyTheme(legacy.workspaceValue);
  if (workspace) steps.push({ target: "workspace", value: workspace });
  return steps;
}
