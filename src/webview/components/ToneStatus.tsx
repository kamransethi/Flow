/**
 * ToneStatus.tsx — a one-line status for Settings rows whose state is a tone
 * (success, info, warning, neutral, error) rather than a save lifecycle.
 * A thin mapping onto the shared InlineStatus and InlineError.
 */

import type { ReactNode } from "react";
import { InlineError } from "./InlineError";
import { InlineStatus, type InlineStatusState } from "./InlineStatus";

export type StatusTone = "success" | "error" | "warning" | "info" | "neutral";

export interface ToneStatusProps {
  tone: StatusTone;
  /** Plain text for an error to render as the shared error block; any node otherwise. */
  children: ReactNode;
  /** Error only: why it happened. */
  reason?: string;
  /** Error only: what the user can do about it. */
  hint?: string;
}

// "info" here reports work in progress, so it keeps the spinner.
const STATE: Record<StatusTone, InlineStatusState> = {
  success: "saved",
  info: "saving",
  warning: "warning",
  neutral: "neutral",
  error: "error",
};

export function ToneStatus({ tone, children, reason, hint }: ToneStatusProps) {
  if (tone === "error" && typeof children === "string") {
    return <InlineError message={children} reason={reason} hint={hint} />;
  }
  return <InlineStatus state={STATE[tone]} message={children} />;
}
