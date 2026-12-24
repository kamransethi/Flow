import { Button } from "./Button";
import { Icon } from "./Icon";
import { InlineProgress } from "./InlineProgress";

export interface InlineErrorAction {
  label: string;
  onClick: () => void;
  variant?: "secondary" | "ghost";
  loading?: boolean;
  disabled?: boolean;
}

export interface InlineErrorProps {
  /** What happened. */
  message: string;
  /** Why it happened. */
  reason?: string;
  /** What the user can do about it. */
  hint?: string;
  /** Inline progress shown for a long-running retry/install. */
  progress?: { label: string; value?: number };
  onRetry?: () => void;
  onDismiss?: () => void;
  retryLabel?: string;
  dismissLabel?: string;
  /** Explicit action buttons; overrides onRetry / onDismiss when present. */
  actions?: InlineErrorAction[];
}

export function InlineError({
  message,
  reason,
  hint,
  progress,
  onRetry,
  onDismiss,
  retryLabel = "Retry",
  dismissLabel = "Dismiss",
  actions,
}: InlineErrorProps) {
  const actionList: InlineErrorAction[] = actions ?? [
    ...(onRetry
      ? [
          {
            label: retryLabel,
            onClick: onRetry,
            variant: "secondary" as const,
          },
        ]
      : []),
    ...(onDismiss
      ? [
          {
            label: dismissLabel,
            onClick: onDismiss,
            variant: "ghost" as const,
          },
        ]
      : []),
  ];
  return (
    <div className="ui-inline-error" role="alert">
      <Icon name="error" size={16} className="ui-inline-error-icon" />
      <div className="ui-inline-error-body">
        <div className="ui-inline-error-title">{message}</div>
        {reason ? <div className="ui-inline-error-reason">{reason}</div> : null}
        {hint ? <div className="ui-inline-error-hint">{hint}</div> : null}
        {progress ? (
          <InlineProgress value={progress.value} label={progress.label} />
        ) : null}
      </div>
      {actionList.length > 0 ? (
        <div className="ui-inline-error-actions">
          {actionList.map((a) => (
            <Button
              key={`${a.label}-${a.variant ?? "secondary"}`}
              variant={a.variant ?? "secondary"}
              size="sm"
              loading={a.loading}
              disabled={a.disabled}
              onClick={a.onClick}
            >
              {a.label}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
