import { Button } from "./Button";
import { Icon } from "./Icon";

export type PanelStatusState = "loading" | "empty" | "error" | "partial";

export interface PanelStatusProps {
  state: PanelStatusState;
  /** Defaults per state: "Loading\u2026", "Nothing here yet", "Something went wrong", "Some content could not be loaded". */
  title?: string;
  description?: string;
  /** Codicon name without prefix; overrides the state default. */
  icon?: string;
  action?: { label: string; onClick: () => void };
}

export const PANEL_STATUS_ICON: Record<PanelStatusState, string> = {
  loading: "loading",
  empty: "inbox",
  error: "error",
  partial: "warning",
};

export const PANEL_STATUS_TITLE: Record<PanelStatusState, string> = {
  loading: "Loading\u2026",
  empty: "Nothing here yet",
  error: "Something went wrong",
  partial: "Some content could not be loaded",
};

export function PanelStatus({
  state,
  title,
  description,
  icon,
  action,
}: PanelStatusProps) {
  const iconName = icon ?? PANEL_STATUS_ICON[state];
  return (
    <div
      className={`ui-panel-status ui-panel-status-${state}`}
      role={state === "error" ? "alert" : "status"}
    >
      <Icon
        name={iconName}
        size={16}
        className={`ui-panel-status-icon${state === "loading" ? " codicon-modifier-spin" : ""}`}
      />
      <div className="ui-panel-status-title">
        {title ?? PANEL_STATUS_TITLE[state]}
      </div>
      {description ? (
        <div className="ui-panel-status-description">{description}</div>
      ) : null}
      {action ? (
        <div className="ui-panel-status-action">
          <Button variant="secondary" size="md" onClick={action.onClick}>
            {action.label}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
