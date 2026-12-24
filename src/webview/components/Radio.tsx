import { useId, useRef, type KeyboardEvent } from "react";
import {
  disabledWiring,
  nextControlIndex,
  radioGroupClass,
  toggleClass,
  type ChoiceOption,
  type ControlOrientation,
} from "../core/uiControlModel";
import type { ControlSize } from "../core/uiButtonModel";

export interface RadioProps {
  name: string;
  value: string;
  label: string;
  hint?: string;
  checked?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  size?: Exclude<ControlSize, "lg">;
  onChange?: (value: string) => void;
}

export function Radio({
  name,
  value,
  label,
  hint,
  checked,
  disabled,
  disabledReason,
  size = "md",
  onChange,
}: RadioProps) {
  const reasonId = useId();
  const hintId = useId();
  const wiring = disabledWiring(disabled === true, disabledReason, reasonId);
  const describedBy =
    [hint ? hintId : "", wiring.describedBy ?? ""].filter(Boolean).join(" ") ||
    undefined;
  return (
    <label
      className={toggleClass({ block: "radio", size, disabled })}
      title={wiring.title}
    >
      <input
        type="radio"
        className="ui-toggle-input"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        aria-describedby={describedBy}
        onChange={() => onChange?.(value)}
      />
      <span className="ui-toggle-body">
        <span className="ui-toggle-label">{label}</span>
        {hint ? (
          <span className="ui-toggle-hint" id={hintId}>
            {hint}
          </span>
        ) : null}
      </span>
      {wiring.hint ? (
        <span className="ui-toggle-reason" id={wiring.hint.id} hidden>
          {wiring.hint.text}
        </span>
      ) : null}
    </label>
  );
}

export interface RadioGroupProps {
  legend: string;
  name?: string;
  options: ChoiceOption[];
  value: string;
  onChange: (value: string) => void;
  orientation?: ControlOrientation;
  size?: Exclude<ControlSize, "lg">;
  disabled?: boolean;
  disabledReason?: string;
  className?: string;
}

export function RadioGroup({
  legend,
  name,
  options,
  value,
  onChange,
  orientation = "vertical",
  size = "md",
  disabled,
  disabledReason,
  className,
}: RadioGroupProps) {
  const generated = useId();
  const groupName = name ?? `ui-radio-${generated}`;
  const ref = useRef<HTMLFieldSetElement>(null);

  const onKeyDown = (event: KeyboardEvent<HTMLFieldSetElement>) => {
    const inputs = Array.from(
      ref.current?.querySelectorAll<HTMLInputElement>("input[type=radio]") ??
        [],
    );
    const current = inputs.findIndex((i) => i === event.target);
    if (current < 0) return;
    const next = nextControlIndex(
      event.key,
      current,
      inputs.map((i) => i.disabled),
      "both",
    );
    if (next === null) return;
    event.preventDefault();
    inputs[next].focus();
    onChange(options[next].value);
  };

  return (
    <fieldset
      ref={ref}
      className={radioGroupClass(orientation, className)}
      disabled={disabled}
      onKeyDown={onKeyDown}
    >
      <legend className="ui-radio-legend">{legend}</legend>
      <div className="ui-radio-options">
        {options.map((opt) => (
          <Radio
            key={opt.value}
            name={groupName}
            value={opt.value}
            label={opt.label}
            hint={opt.hint}
            checked={opt.value === value}
            disabled={opt.disabled || disabled}
            disabledReason={disabledReason}
            size={size}
            onChange={onChange}
          />
        ))}
      </div>
    </fieldset>
  );
}
