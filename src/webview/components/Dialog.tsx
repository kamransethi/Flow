import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "./Button";
import { Icon } from "./Icon";

export interface DialogAction {
  label: string;
  onClick: () => void;
}

export interface DialogProps {
  open: boolean;
  title: string;
  /** Called on Escape or the close button. Backdrop clicks never call it. */
  onCancel: () => void;
  children?: ReactNode;
  size?: "sm" | "md" | "lg";
  cancelLabel?: string;
  primary?: DialogAction & {
    disabled?: boolean;
    /** Required whenever `disabled` is true: why the action is unavailable. */
    disabledReason?: string;
  };
  secondary?: DialogAction;
  /**
   * `{ confirmLabel, onClick }`: destructive confirmation; the confirm button is the
   * solid red primary and Cancel is focused first (`primary` is ignored).
   * `{ label, onClick }`: danger action placed far left.
   */
  destructive?:
    | { confirmLabel: string; onClick: () => void }
    | { label: string; onClick: () => void; icon?: string };
  pending?: boolean;
  pendingLabel?: string;
  error?: string | null;
}

export function Dialog({
  open,
  title,
  onCancel,
  children,
  size = "md",
  cancelLabel = "Cancel",
  primary,
  secondary,
  destructive,
  pending = false,
  pendingLabel = "Working...",
  error,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const hintId = useId();
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;
  const pendingRef = useRef(pending);
  pendingRef.current = pending;

  const confirmation =
    destructive && "confirmLabel" in destructive ? destructive : null;
  const farLeft = destructive && "label" in destructive ? destructive : null;

  useEffect(() => {
    const el = ref.current;
    if (!el || !open) return;
    const opener = document.activeElement as HTMLElement | null;
    el.showModal();
    if (confirmation) cancelRef.current?.focus();
    return () => {
      if (el.open) el.close();
      opener?.focus?.();
    };
    // Focus target depends only on the dialog kind at open time.
  }, [open]);

  const requestCancel = (): void => {
    if (!pendingRef.current) onCancelRef.current();
  };

  if (!open) return null;

  const primaryDisabled = pending || !!primary?.disabled;
  const hint =
    !pending && primary?.disabled ? primary.disabledReason : undefined;

  return (
    <dialog
      ref={ref}
      className={`ui-dialog ui-dialog-${size}`}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        requestCancel();
      }}
    >
      <form
        className="ui-dialog-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!primaryDisabled) (confirmation ?? primary)?.onClick();
        }}
      >
        <div className="ui-dialog-header">
          <h2 id={titleId} className="ui-dialog-title">
            {title}
          </h2>
          <button
            type="button"
            className="ui-dialog-close"
            aria-label="Close"
            disabled={pending}
            onClick={requestCancel}
          >
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="ui-dialog-body">{children}</div>
        <p id={hintId} className="ui-dialog-hint" hidden={!hint}>
          {hint}
        </p>
        <div className="ui-dialog-status" role="status">
          {pending ? (
            <span className="ui-dialog-progress">{pendingLabel}</span>
          ) : error ? (
            <span className="ui-dialog-error" role="alert">
              {error}
            </span>
          ) : null}
        </div>
        <div className="ui-dialog-footer">
          <div className="ui-dialog-footer-start">
            {farLeft && (
              <Button
                variant="danger"
                iconStart={farLeft.icon ?? "trash"}
                disabled={pending}
                onClick={farLeft.onClick}
              >
                {farLeft.label}
              </Button>
            )}
          </div>
          <div className="ui-dialog-footer-end">
            <Button
              ref={cancelRef}
              variant="secondary"
              disabled={pending}
              onClick={requestCancel}
            >
              {cancelLabel}
            </Button>
            {secondary && (
              <Button
                variant="secondary"
                disabled={pending}
                onClick={secondary.onClick}
              >
                {secondary.label}
              </Button>
            )}
            {confirmation ? (
              <Button
                type="submit"
                variant="danger"
                solid
                iconStart="trash"
                disabled={pending}
              >
                {confirmation.confirmLabel}
              </Button>
            ) : primary ? (
              <Button
                type="submit"
                variant="primary"
                disabled={primaryDisabled}
                aria-describedby={hint ? hintId : undefined}
              >
                {primary.label}
              </Button>
            ) : null}
          </div>
        </div>
      </form>
    </dialog>
  );
}
