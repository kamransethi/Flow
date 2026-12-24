import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { SettingOverrideScope } from "../../../shared/settingsPages";
import type { SettingRowProps } from "../../components/SettingRow";
import { openNativeSetting } from "./settingsMessaging";

const MAX_VALUE_CHARS = 80;

/** One line for the overriding value: JSON, shortened. */
export function formatOverrideValue(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  const text = typeof value === "string" ? value : JSON.stringify(value);
  if (text === undefined) return undefined;
  return text.length > MAX_VALUE_CHARS
    ? `${text.slice(0, MAX_VALUE_CHARS - 1)}…`
    : text;
}

interface OverridesValue {
  overrides: Record<string, SettingOverrideScope>;
  /** The overriding value per key, shown beside the badge. */
  values?: Record<string, unknown>;
  /** Asks the user, then removes the override. */
  requestReset: (key: string, scope: SettingOverrideScope) => void;
}

const SettingsOverridesContext = createContext<OverridesValue>({
  overrides: {},
  values: {},
  requestReset: () => {},
});

export function SettingsOverridesProvider({
  overrides,
  values,
  requestReset,
  children,
}: OverridesValue & { children: ReactNode }) {
  const value = useMemo(
    () => ({ overrides, values, requestReset }),
    [overrides, values, requestReset],
  );
  return (
    <SettingsOverridesContext.Provider value={value}>
      {children}
    </SettingsOverridesContext.Provider>
  );
}

export type WorkspaceOverrideRowProps = Pick<
  SettingRowProps,
  | "workspaceOverride"
  | "workspaceOverrideScope"
  | "workspaceOverrideValue"
  | "onEditWorkspaceOverride"
  | "onResetWorkspaceOverride"
>;

/** Props that make a row show "Modified in Workspace" with its reset action. */
export function useWorkspaceOverrideProps(
  key: string | undefined,
): WorkspaceOverrideRowProps {
  const { overrides, values, requestReset } = useContext(
    SettingsOverridesContext,
  );
  const scope = key ? overrides[key] : undefined;
  return useMemo(
    () =>
      scope && key
        ? {
            workspaceOverride: true,
            workspaceOverrideScope: scope,
            workspaceOverrideValue: formatOverrideValue(values?.[key]),
            onEditWorkspaceOverride: () => openNativeSetting(key),
            onResetWorkspaceOverride: () => requestReset(key, scope),
          }
        : {},
    [key, scope, values, requestReset],
  );
}
