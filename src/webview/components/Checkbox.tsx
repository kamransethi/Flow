import { useEffect, useId, useRef, type InputHTMLAttributes } from "react";
import { disabledWiring, toggleClass } from "../core/uiControlModel";
import type { ControlSize } from "../core/uiButtonModel";

export interface CheckboxProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "size" | "className" | "children"
> {
  label?: string;
  /** Secondary text under the label. */
  hint?: string;
  /** Mixed state; cleared by the browser on the next click. */
  indeterminate?: boolean;
  size?: Exclude<ControlSize, "lg">;
  /** Required whenever the checkbox is disabled for a reason the user can act on. */
  disabledReason?: string;
  className?: string;
}

export function Checkbox({
  label,
  hint,
  indeterminate = false,
  size = "md",
  disabled,
  disabledReason,
  className,
  ...rest
}: CheckboxProps) {
  const ref = useRef<HTMLInputElement>(null);
  const reasonId = useId();
  const hintId = useId();
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  const wiring = disabledWiring(disabled === true, disabledReason, reasonId);
  const describedBy =
    [hint ? hintId : "", wiring.describedBy ?? "", rest["aria-describedby"]]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <label
      className={toggleClass({
        block: "checkbox",
        size,
        disabled,
        extraClass: className,
      })}
      title={wiring.title}
    >
      <input
        {...rest}
        ref={ref}
        type="checkbox"
        className="ui-toggle-input"
        disabled={disabled}
        data-indeterminate={indeterminate ? "true" : undefined}
        aria-checked={indeterminate ? "mixed" : undefined}
        aria-describedby={describedBy}
      />
      {label || hint ? (
        <span className="ui-toggle-body">
          {label ? <span className="ui-toggle-label">{label}</span> : null}
          {hint ? (
            <span className="ui-toggle-hint" id={hintId}>
              {hint}
            </span>
          ) : null}
        </span>
      ) : null}
      {wiring.hint ? (
        <span className="ui-toggle-reason" id={wiring.hint.id} hidden>
          {wiring.hint.text}
        </span>
      ) : null}
    </label>
  );
}
