import {
  createContext,
  useContext,
  useId,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";

import {
  numberInputAttrs,
  parseNumberText,
  type NumberRules,
} from "../core/numberField";

export type ControlSize = "sm" | "md" | "lg";

interface FieldContextValue {
  id: string;
  describedBy: string | undefined;
  invalid: boolean;
  required: boolean;
}

export const FieldContext = createContext<FieldContextValue | null>(null);

export interface FieldProps {
  label: string;
  /** Hint shown under the control. */
  description?: ReactNode;
  /** Shown under the control and marks it invalid. Set it on blur or submit, not per keystroke. */
  error?: string;
  required?: boolean;
  /** Id for the control; generated when omitted. */
  id?: string;
  className?: string;
  /** An Input, Select or Textarea; it picks up id and aria wiring from the Field. */
  children: ReactNode;
}

export function Field({
  label,
  description,
  error,
  required = false,
  id,
  className,
  children,
}: FieldProps) {
  const generated = useId();
  const controlId = id ?? `ui-field-${generated}`;
  const descId = `${controlId}-desc`;
  const errId = `${controlId}-err`;
  const hasError = !!error;
  const describedBy =
    [description ? descId : "", hasError ? errId : ""]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <FieldContext.Provider
      value={{ id: controlId, describedBy, invalid: hasError, required }}
    >
      <div
        className={`ui-field${hasError ? " ui-field-invalid" : ""}${className ? ` ${className}` : ""}`}
      >
        <label className="ui-field-label" htmlFor={controlId}>
          {label}
          {required ? (
            <span className="ui-field-required" aria-hidden="true">
              {" "}
              *
            </span>
          ) : null}
        </label>
        <div className="ui-field-control">{children}</div>
        {description ? (
          <div className="ui-field-description" id={descId}>
            {description}
          </div>
        ) : null}
        {hasError ? (
          <div className="ui-field-error" id={errId} role="alert">
            {error}
          </div>
        ) : null}
      </div>
    </FieldContext.Provider>
  );
}

interface ControlCommon {
  size?: ControlSize;
  invalid?: boolean;
  /** Why the control is disabled; shown as a tooltip and implies `disabled`. */
  disabledReason?: string;
}

function useControlProps(
  block: string,
  { size, invalid, disabledReason }: ControlCommon,
  own: { id?: string; disabled?: boolean; required?: boolean },
  className: string | undefined,
) {
  const ctx = useContext(FieldContext);
  const isInvalid = !!(invalid || ctx?.invalid);
  return {
    id: own.id ?? ctx?.id,
    className: `ui-${block}${size ? ` ui-${block}-${size}` : ""}${isInvalid ? ` ui-${block}-invalid` : ""}${className ? ` ${className}` : ""}`,
    "aria-invalid": isInvalid ? (true as const) : undefined,
    "aria-describedby": ctx?.describedBy,
    "aria-required":
      own.required || ctx?.required ? (true as const) : undefined,
    disabled: own.disabled || !!disabledReason || undefined,
    title: disabledReason,
  };
}

export type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "size"> &
  ControlCommon;

export function Input({
  size = "md",
  invalid,
  disabledReason,
  className,
  ...rest
}: InputProps) {
  const p = useControlProps(
    "input",
    { size, invalid, disabledReason },
    rest,
    className,
  );
  return <input type="text" {...rest} {...stripUndefined(p)} />;
}

export type NumberInputProps = Omit<
  InputProps,
  "value" | "defaultValue" | "onChange" | "type" | "min" | "max" | "step"
> &
  NumberRules & {
    /** The committed value; null renders an empty field. */
    value: number | null;
    /** `null` for empty or non-numeric text, never NaN. `raw` is the typed text. */
    onValueChange: (value: number | null, raw: string) => void;
  };

/**
 * Keeps the typed text while the field has focus so an emptied or half-typed
 * number can exist; on blur it shows `value` again (the last committed one).
 */
export function NumberInput({
  value,
  onValueChange,
  min,
  max,
  step,
  integer,
  onBlur,
  ...rest
}: NumberInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const attrs = numberInputAttrs({ min, max, step, integer });
  return (
    <Input
      {...rest}
      type="number"
      inputMode={attrs.inputMode}
      min={attrs.min}
      max={attrs.max}
      step={attrs.step}
      value={draft ?? (value === null ? "" : String(value))}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        onValueChange(parseNumberText(raw), raw);
      }}
      onBlur={(e) => {
        setDraft(null);
        onBlur?.(e);
      }}
    />
  );
}

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export type SelectProps = Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  "size" | "children"
> &
  ControlCommon & { options: SelectOption[] };

export function Select({
  size = "md",
  invalid,
  disabledReason,
  className,
  options,
  ...rest
}: SelectProps) {
  const p = useControlProps(
    "select",
    { size, invalid, disabledReason },
    rest,
    className,
  );
  return (
    <select {...rest} {...stripUndefined(p)}>
      {options.map((o) => (
        <option key={o.value} value={o.value} disabled={o.disabled}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> &
  Omit<ControlCommon, "size">;

export function Textarea({
  invalid,
  disabledReason,
  className,
  rows = 3,
  ...rest
}: TextareaProps) {
  const p = useControlProps(
    "textarea",
    { invalid, disabledReason },
    rest,
    className,
  );
  return <textarea rows={rows} {...rest} {...stripUndefined(p)} />;
}

function stripUndefined<T extends object>(o: T): T {
  return Object.fromEntries(
    Object.entries(o).filter(([, v]) => v !== undefined),
  ) as T;
}
