import { useId, type ReactNode } from "react";
import { Select, type SelectOption } from "../../components/Field";
import { Switch } from "../../components/Switch";
import { SettingRow, type SettingRowProps } from "../../components/SettingRow";
import { useWorkspaceOverrideProps } from "./settingsOverrides";

export function SettingsSection({
  children,
  id,
}: {
  children: ReactNode;
  id?: string;
}) {
  return (
    <div id={id} className="ui-setting-section">
      {children}
    </div>
  );
}

export function SectionHeading({
  icon,
  title,
}: {
  icon?: ReactNode;
  title: string;
}) {
  return (
    <div className="ui-setting-section-heading">
      {icon ? <span className="ui-setting-section-icon">{icon}</span> : null}
      <div>{title}</div>
    </div>
  );
}

export function SettingsGroup({ children }: { children: ReactNode }) {
  return <div className="ui-setting-group">{children}</div>;
}

export function SelectControl({
  value,
  onValueChange,
  options,
  testId,
  ariaLabel,
  id,
  disabledReason,
}: {
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  testId: string;
  ariaLabel: string;
  id?: string;
  disabledReason?: string;
}) {
  return (
    <Select
      id={id}
      value={value}
      onChange={(e) => onValueChange(e.target.value)}
      aria-label={ariaLabel}
      data-testid={testId}
      options={options}
      disabledReason={disabledReason}
    />
  );
}

export function SettingsSwitchRow({
  label,
  description,
  checked,
  onChange,
  disabled = false,
  testId,
  ...rowProps
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  testId?: string;
} & Pick<
  SettingRowProps,
  | "settingKey"
  | "status"
  | "modified"
  | "onReset"
  | "workspaceOverride"
  | "workspaceOverrideScope"
  | "onResetWorkspaceOverride"
  | "disabledReason"
>) {
  const generatedId = useId();
  const overrideProps = useWorkspaceOverrideProps(rowProps.settingKey);
  const switchId = testId ? `switch-${testId}` : generatedId;

  return (
    <SettingRow
      label={label}
      description={description}
      testId={testId}
      controlId={switchId}
      controlWidth="auto"
      {...overrideProps}
      {...rowProps}
    >
      <Switch
        id={switchId}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        disabled={disabled || !!rowProps.disabledReason}
      />
    </SettingRow>
  );
}
