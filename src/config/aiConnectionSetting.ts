/**
 * Pure decision logic for the `llmProvider` -> `aiConnection` and
 * `aiModel` -> `ideAgentModel` migration (spec 129, ADR 0016). No `vscode`
 * import: callers pass in `config.inspect()` results. Mirrors themeSetting.ts.
 */

import {
  asAiConnection,
  legacyProviderToConnection,
  type AiConnection,
} from "../shared/aiConnection";
import type { InspectedSetting } from "./themeSetting";

export interface MigrationStep<T> {
  target: "global" | "workspace";
  value: T;
}

/** Most specific explicit value across scopes that `parse` accepts. */
function explicitValue<T>(
  setting: InspectedSetting | undefined,
  parse: (value: unknown) => T | undefined,
): T | undefined {
  if (!setting) return undefined;
  return (
    parse(setting.workspaceFolderValue) ??
    parse(setting.workspaceValue) ??
    parse(setting.globalValue)
  );
}

/** Copy steps from `legacy` onto an unset `current`, per scope. */
function planCopy<T>(
  current: InspectedSetting | undefined,
  legacy: InspectedSetting | undefined,
  parseCurrent: (value: unknown) => unknown,
  parseLegacy: (value: unknown) => T | undefined,
): MigrationStep<T>[] {
  if (explicitValue(current, parseCurrent) !== undefined || !legacy) return [];
  const steps: MigrationStep<T>[] = [];
  const global = parseLegacy(legacy.globalValue);
  if (global !== undefined) steps.push({ target: "global", value: global });
  const workspace = parseLegacy(legacy.workspaceValue);
  if (workspace !== undefined) {
    steps.push({ target: "workspace", value: workspace });
  }
  return steps;
}

const asString = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

const asNonEmptyString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value : undefined;

/**
 * Effective connection: `aiConnection` if explicitly set, else the legacy
 * `llmProvider` mapped, else "disabled" (ADR 0016's default).
 */
export function resolveAiConnection(
  current: InspectedSetting | undefined,
  legacy: InspectedSetting | undefined,
): AiConnection {
  return (
    explicitValue(current, asAiConnection) ??
    explicitValue(legacy, legacyProviderToConnection) ??
    "disabled"
  );
}

/** Steps copying an explicit `llmProvider` onto an unset `aiConnection`. */
export function planAiConnectionMigration(
  current: InspectedSetting | undefined,
  legacy: InspectedSetting | undefined,
): MigrationStep<AiConnection>[] {
  return planCopy(current, legacy, asAiConnection, legacyProviderToConnection);
}

/** Effective IDE agent model: explicit value, else legacy `aiModel`, else "". */
export function resolveIdeAgentModel(
  current: InspectedSetting | undefined,
  legacy: InspectedSetting | undefined,
): string {
  return (
    explicitValue(current, asString) ??
    explicitValue(legacy, asNonEmptyString) ??
    ""
  );
}

/** Steps copying an explicit `aiModel` onto an unset `ideAgentModel`. */
export function planIdeAgentModelMigration(
  current: InspectedSetting | undefined,
  legacy: InspectedSetting | undefined,
): MigrationStep<string>[] {
  return planCopy(current, legacy, asString, asNonEmptyString);
}
