import { memo, useId, type ReactNode } from "react";
import type { SettingStatus } from "../chrome/settings/settingStatus";
import type { SettingOverrideScope } from "../../shared/settingsPages";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { IconButton } from "./IconButton";
import { Icon } from "./Icon";
import { InlineStatus, type InlineStatusState } from "./InlineStatus";

export type SettingRowControlWidth = "auto" | "compact" | "default" | "wide";

export interface SettingRowProps {
  label: string;
  description?: ReactNode;
  /** The control. */
  children: ReactNode;
  controlWidth?: SettingRowControlWidth;
  testId?: string;
  /** Bare registry key; names the `status-<key>` and `error-<key>` test ids. */
  settingKey?: string;
  /** Result of the last write: a "Saved" tick or the inline error. */
  status?: SettingStatus;
  /** Local validation message; wins over `status` and the write is not attempted. */
  validationError?: string;
  /** The value differs from the default; shows the reset affordance. */
  modified?: boolean;
  onReset?: () => void;
  /** A Workspace or workspace-folder value overrides the value shown here. */
  workspaceOverride?: boolean;
  /** Which scope holds the override; names it in the tooltip. */
  workspaceOverrideScope?: SettingOverrideScope;
  /** The overriding value, shown under the description with an Edit action. */
  workspaceOverrideValue?: string;
  /** Opens the setting in VS Code's Settings editor to change the override. */
  onEditWorkspaceOverride?: () => void;
  /** Removes the override. Shown as "Reset workspace override" next to the badge. */
  onResetWorkspaceOverride?: () => void;
  /** Why the control is disabled; shown as a visible hint under the description. */
  disabledReason?: string;
  /** Id of the control; turns the label into a <label for>. */
  controlId?: string;
  /** Extra content under the control, e.g. a reachability line. */
  footer?: ReactNode;
}

export function workspaceOverrideHint(scope?: SettingOverrideScope): string {
  const where =
    scope === "workspaceFolder" ? "This workspace folder" : "This workspace";
  return `${where} stores its own value for this setting, so a change made here is saved to your user settings but does not apply in it.`;
}

export function settingRowStatusState(
  status: SettingStatus | undefined,
  validationError: string | undefined,
): { state: InlineStatusState; message?: string } {
  if (validationError) return { state: "error", message: validationError };
  if (status?.state === "error")
    return { state: "error", message: status.message };
  if (status?.state === "saved") return { state: "saved" };
  return { state: "idle" };
}

/**
 * One setting: label, description, control and the feedback that belongs to it.
 * Instant-save preferences get a "Saved" tick or an inline error; reset and the
 * workspace-override badge sit with the label.
 */
export const SettingRow = memo(function SettingRow({
  label,
  description,
  children,
  controlWidth = "default",
  testId,
  settingKey,
  status,
  validationError,
  modified,
  onReset,
  workspaceOverride,
  workspaceOverrideScope,
  workspaceOverrideValue,
  onEditWorkspaceOverride,
  onResetWorkspaceOverride,
  disabledReason,
  controlId,
  footer,
}: SettingRowProps) {
  const reasonId = useId();
  const { state, message } = settingRowStatusState(status, validationError);
  const statusTestId = settingKey
    ? validationError
      ? `error-${settingKey}`
      : `status-${settingKey}`
    : undefined;
  const labelEl = controlId ? (
    <label
      className="ui-setting-row-label"
      htmlFor={controlId}
      aria-describedby={disabledReason ? reasonId : undefined}
    >
      {label}
    </label>
  ) : (
    <div className="ui-setting-row-label">{label}</div>
  );

  return (
    <div
      className={`ui-setting-row${disabledReason ? " ui-setting-row-disabled" : ""}`}
      data-testid={testId}
      data-setting-key={settingKey}
    >
      <div className="ui-setting-row-text">
        <div className="ui-setting-row-title">
          {labelEl}
          {workspaceOverride ? (
            <span
              className="ui-setting-row-override"
              title={workspaceOverrideHint(workspaceOverrideScope)}
            >
              <Badge variant="accent" size="sm">
                Modified in Workspace
              </Badge>
              {onResetWorkspaceOverride ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onResetWorkspaceOverride}
                  aria-label={`Reset workspace override for ${label}`}
                >
                  Reset workspace override
                </Button>
              ) : null}
            </span>
          ) : null}
          {modified && onReset ? (
            <IconButton
              icon="discard"
              label={`Reset ${label} to default`}
              size="sm"
              onClick={onReset}
            />
          ) : null}
        </div>
        {description ? (
          <div className="ui-setting-row-description">{description}</div>
        ) : null}
        {workspaceOverride && workspaceOverrideValue !== undefined ? (
          <div
            className="ui-setting-row-override-value"
            data-testid={
              settingKey ? `override-value-${settingKey}` : undefined
            }
          >
            {workspaceOverrideScope === "workspaceFolder"
              ? "Folder value"
              : "Workspace value"}
            : <code>{workspaceOverrideValue}</code>
            {onEditWorkspaceOverride ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={onEditWorkspaceOverride}
                aria-label={`Edit workspace value for ${label}`}
              >
                Edit
              </Button>
            ) : null}
          </div>
        ) : null}
        {disabledReason ? (
          <div className="ui-setting-row-reason" id={reasonId}>
            <Icon name="info" size={14} />
            {disabledReason}
          </div>
        ) : null}
      </div>
      <div
        className={`ui-setting-row-control ui-setting-row-control-${controlWidth}`}
      >
        {children}
        <div className="ui-setting-row-status" data-testid={statusTestId}>
          <InlineStatus state={state} message={message} />
        </div>
        {footer}
      </div>
    </div>
  );
});
