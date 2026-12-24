import { useId, type InputHTMLAttributes } from "react";
import { disabledWiring, toggleClass } from "../core/uiControlModel";
import type { ControlSize } from "../core/uiButtonModel";

export interface SwitchProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "size" | "className" | "role" | "children"
> {
  /** Visible label; omit when an enclosing row labels the switch (then pass aria-label). */
  label?: string;
  hint?: string;
  size?: Exclude<ControlSize, "lg">;
  /** Required whenever the switch is disabled for a reason the user can act on. */
  disabledReason?: string;
  className?: string;
}

export function Switch({
  label,
  hint,
  size = "md",
  disabled,
  disabledReason,
  className,
  ...rest
}: SwitchProps) {
  const reasonId = useId();
  const hintId = useId();
  const wiring = disabledWiring(disabled === true, disabledReason, reasonId);
  const describedBy =
    [hint ? hintId : "", wiring.describedBy ?? "", rest["aria-describedby"]]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <label
      className={toggleClass({
        block: "switch",
        size,
        disabled,
        extraClass: className,
      })}
      title={wiring.title}
    >
      <span className="ui-switch-control">
        <input
          {...rest}
          type="checkbox"
          role="switch"
          className="ui-toggle-input"
          disabled={disabled}
          aria-describedby={describedBy}
        />
        <span className="ui-switch-track" aria-hidden="true">
          <span className="ui-switch-thumb" />
        </span>
      </span>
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
