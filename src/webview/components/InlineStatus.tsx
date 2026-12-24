import { memo, type ReactNode } from "react";
import { Icon } from "./Icon";

export type InlineStatusState =
  "idle" | "saving" | "saved" | "error" | "warning" | "info" | "neutral";

export interface InlineStatusProps {
  state: InlineStatusState;
  /** Error text (state "error"). Overrides the default label for other states. */
  message?: ReactNode;
  className?: string;
}

export const INLINE_STATUS_ICON: Record<
  Exclude<InlineStatusState, "idle">,
  string
> = {
  saving: "loading",
  saved: "check",
  error: "error",
  warning: "warning",
  info: "info",
  neutral: "circle-outline",
};

export const INLINE_STATUS_LABEL: Record<
  Exclude<InlineStatusState, "idle">,
  string
> = {
  saving: "Saving\u2026",
  saved: "Saved",
  error: "Could not save.",
  warning: "",
  info: "",
  neutral: "",
};

/**
 * Persistent live region: idle renders an empty status element so screen readers
 * announce the text when it changes.
 */
export const InlineStatus = memo(function InlineStatus({
  state,
  message,
  className,
}: InlineStatusProps) {
  const cls = `ui-inline-status ui-inline-status-${state}${className ? ` ${className}` : ""}`;
  if (state === "idle") {
    return <span className={cls} role="status" />;
  }
  return (
    <span className={cls} role={state === "error" ? "alert" : "status"}>
      <Icon
        name={INLINE_STATUS_ICON[state]}
        size={16}
        className={state === "saving" ? "codicon-modifier-spin" : undefined}
      />
      <span className="ui-inline-status-text">
        {message ?? INLINE_STATUS_LABEL[state]}
      </span>
    </span>
  );
});
