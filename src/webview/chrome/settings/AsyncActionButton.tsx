/**
 * AsyncActionButton.tsx — a Settings-panel button that encodes the
 * "Button Loading-State Decision Rule" (harness/docs/DESIGN.md § 8): an
 * in-flight async action disables the button, shows the shared spinner and
 * swaps the label to a present-participle ("Installing…", "Testing…").
 */

import { memo } from "react";
import { Button, type ButtonProps } from "../../components/Button";

export interface AsyncActionButtonProps {
  /** Label shown when idle, e.g. "Test connection". */
  idleLabel: string;
  /** Present-participle label shown while busy, e.g. "Testing…". */
  busyLabel: string;
  /** Whether the async action is currently in flight. */
  busy: boolean;
  /** Additional disabled condition (combined with `busy`). */
  disabled?: boolean;
  /** Why the button is disabled, shown as a tooltip. */
  disabledReason?: string;
  onClick: () => void;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  "aria-label"?: string;
  "data-testid"?: string;
}

export const AsyncActionButton = memo(function AsyncActionButton({
  idleLabel,
  busyLabel,
  busy,
  disabled,
  disabledReason,
  onClick,
  variant,
  size,
  "aria-label": ariaLabel,
  "data-testid": dataTestId,
}: AsyncActionButtonProps) {
  return (
    <Button
      variant={variant}
      size={size}
      loading={busy}
      disabled={disabled}
      disabledReason={disabledReason}
      onClick={onClick}
      aria-label={ariaLabel}
      data-testid={dataTestId}
    >
      {busy ? busyLabel : idleLabel}
    </Button>
  );
});
