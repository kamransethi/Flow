import { useId, type CSSProperties, type InputHTMLAttributes } from "react";
import {
  disabledWiring,
  sliderClass,
  sliderFillStyle,
} from "../core/uiControlModel";
import type { ControlSize } from "../core/uiButtonModel";

export interface SliderProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "size" | "className" | "value" | "min" | "max" | "step" | "onChange"
> {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  /** Text for the value readout; defaults to the number. Pass `null` to hide it. */
  formatValue?: ((value: number) => string) | null;
  size?: Exclude<ControlSize, "lg">;
  disabledReason?: string;
  className?: string;
}

export function Slider({
  value,
  min,
  max,
  step = 1,
  onChange,
  formatValue,
  size = "md",
  disabled,
  disabledReason,
  className,
  ...rest
}: SliderProps) {
  const reasonId = useId();
  const wiring = disabledWiring(disabled === true, disabledReason, reasonId);
  const readout =
    formatValue === null
      ? null
      : formatValue
        ? formatValue(value)
        : String(value);
  const describedBy =
    [wiring.describedBy ?? "", rest["aria-describedby"]]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <div
      className={sliderClass(size, className)}
      title={wiring.title}
      style={
        {
          "--ui-slider-fill": sliderFillStyle(value, min, max),
        } as CSSProperties
      }
    >
      <input
        {...rest}
        type="range"
        className="ui-slider-input"
        value={value}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        aria-valuetext={readout ?? undefined}
        aria-describedby={describedBy}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
      {readout !== null ? (
        <output className="ui-slider-value">{readout}</output>
      ) : null}
      {wiring.hint ? (
        <span className="ui-toggle-reason" id={wiring.hint.id} hidden>
          {wiring.hint.text}
        </span>
      ) : null}
    </div>
  );
}
