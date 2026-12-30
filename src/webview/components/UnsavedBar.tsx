/**
 * UnsavedBar.tsx — the sticky bar for Settings pages that edit a draft
 * (MCP toolsets, Quick prompts). Discard (ghost) then one primary, last on the
 * right. While `dirty`, it tells the Settings navigation guard that leaving
 * the page needs confirmation; unmounting clears that flag.
 */

import { Button } from "./Button";
import { useReportSettingsDirty } from "../chrome/settings/settingsDirtyGuard";

export interface UnsavedBarProps {
  message: string;
  primaryLabel: string;
  /** Primary label while `busy`, e.g. "Applying…". Defaults to `primaryLabel`. */
  busyLabel?: string;
  /** The primary action is in flight. */
  busy?: boolean;
  primaryDisabled?: boolean;
  /** Why the primary is disabled; shown as a tooltip. */
  primaryDisabledReason?: string;
  onPrimary: () => void;
  /** Drop the draft. The bar is unmounted by the caller once the draft is clean. */
  onDiscard: () => void;
  discardLabel?: string;
  /** Discard throws the draft away, so it is red (default true); false for a plain "Close". */
  discardDanger?: boolean;
  /** Whether the draft differs from what is saved. Default true. */
  dirty?: boolean;
  testId?: string;
  primaryTestId?: string;
}

export function UnsavedBar({
  message,
  primaryLabel,
  busyLabel,
  busy = false,
  primaryDisabled,
  primaryDisabledReason,
  onPrimary,
  onDiscard,
  discardLabel = "Discard",
  discardDanger = true,
  dirty = true,
  testId,
  primaryTestId,
}: UnsavedBarProps) {
  useReportSettingsDirty(dirty);
  return (
    <div className="ui-unsaved-bar" role="status" data-testid={testId}>
      <span className="ui-unsaved-bar-message">{message}</span>
      <div className="ui-unsaved-bar-actions">
        <Button
          variant={discardDanger ? "danger" : "ghost"}
          iconStart={discardDanger ? "trash" : undefined}
          onClick={onDiscard}
          disabled={busy}
        >
          {discardLabel}
        </Button>
        <Button
          variant="primary"
          loading={busy}
          disabled={primaryDisabled}
          disabledReason={primaryDisabled ? primaryDisabledReason : undefined}
          onClick={onPrimary}
          data-testid={primaryTestId}
        >
          {busy ? (busyLabel ?? primaryLabel) : primaryLabel}
        </Button>
      </div>
    </div>
  );
}
