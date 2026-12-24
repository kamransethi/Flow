import { Button } from "./Button";
import { Icon } from "./Icon";

export interface EmptyStateProps {
  /** Codicon name without the `codicon-` prefix, e.g. "search". */
  icon?: string;
  title: string;
  description?: string;
  action?: { label: string; onClick: () => void };
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: EmptyStateProps) {
  return (
    <div className="ui-empty-state">
      {icon ? (
        <Icon name={icon} size={16} className="ui-empty-state-icon" />
      ) : null}
      <div className="ui-empty-state-title">{title}</div>
      {description ? (
        <div className="ui-empty-state-description">{description}</div>
      ) : null}
      {action ? (
        <div className="ui-empty-state-action">
          <Button variant="secondary" size="md" onClick={action.onClick}>
            {action.label}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
