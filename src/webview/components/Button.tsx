import {
  useId,
  type ButtonHTMLAttributes,
  type ReactNode,
  type Ref,
} from "react";
import {
  buttonModel,
  iconSizeForControl,
  type ButtonVariant,
  type ControlSize,
} from "../core/uiButtonModel";
import { Icon } from "./Icon";
import { Spinner } from "./Spinner";

export interface ButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "type" | "className"
> {
  /** Default "secondary". "danger" is the shared red-tinted destructive style. */
  variant?: ButtonVariant;
  size?: ControlSize;
  /**
   * Solid red fill (variant "danger" only). Reserved for the final confirm of a
   * destructive confirmation dialog; every other destructive action is plain danger.
   */
  solid?: boolean;
  /** Shows a spinner and disables the button. */
  loading?: boolean;
  /** Required whenever a button is disabled for a reason the user can act on. */
  disabledReason?: string;
  /** Toggle state (aria-pressed); omit for a plain button. */
  pressed?: boolean;
  iconStart?: string;
  iconEnd?: string;
  type?: "button" | "submit" | "reset";
  className?: string;
  children?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

export function Button({
  variant,
  size = "md",
  solid,
  loading,
  disabled,
  disabledReason,
  pressed,
  iconStart,
  iconEnd,
  type = "button",
  className,
  ref,
  children,
  ...rest
}: ButtonProps) {
  const hintId = useId();
  const model = buttonModel({
    variant,
    size,
    solid,
    loading,
    disabled,
    disabledReason,
    hintId,
    pressed,
    extraClass: className,
  });
  const iconSize = iconSizeForControl(size);
  return (
    <button
      {...rest}
      ref={ref}
      type={type}
      className={model.className}
      disabled={model.disabled}
      title={model.attrs.title ?? rest.title}
      aria-pressed={pressed}
      aria-busy={model.attrs["aria-busy"] as "true" | undefined}
      aria-describedby={
        model.attrs["aria-describedby"] ?? rest["aria-describedby"]
      }
    >
      {loading ? (
        <Spinner size="sm" />
      ) : iconStart ? (
        <Icon name={iconStart} size={iconSize} />
      ) : null}
      <span className="ui-button-label">{children}</span>
      {iconEnd ? <Icon name={iconEnd} size={iconSize} /> : null}
      {model.hint ? (
        <span className="ui-button-hint" id={model.hint.id} hidden>
          {model.hint.text}
        </span>
      ) : null}
    </button>
  );
}
