import { useId, type ButtonHTMLAttributes } from "react";
import {
  iconButtonModel,
  iconSizeForControl,
  type ControlSize,
} from "../core/uiButtonModel";
import { Icon } from "./Icon";
import { Tooltip } from "./Popover";

export interface IconButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "type" | "className" | "children" | "aria-label"
> {
  /** Codicon or gap-icon name. */
  icon: string;
  /** Required: becomes aria-label and the tooltip. */
  label: string;
  size?: ControlSize;
  /** Red text/icon; for destructive actions. */
  danger?: boolean;
  /** Toggle state; omit for a plain button. */
  pressed?: boolean;
  disabledReason?: string;
  className?: string;
  /**
   * Show the label (or the disabled reason) in the shared `Tooltip`, the way
   * the editor toolbar does, instead of the native `title`.
   */
  tooltip?: "top" | "bottom";
}

export function IconButton({
  icon,
  label,
  size = "md",
  danger,
  pressed,
  disabled,
  disabledReason,
  className,
  tooltip,
  ...rest
}: IconButtonProps) {
  const hintId = useId();
  const model = iconButtonModel({
    label,
    size,
    danger,
    pressed,
    disabled,
    disabledReason,
    hintId,
    extraClass: className,
  });
  const button = (
    <button
      {...rest}
      type="button"
      className={model.className}
      disabled={model.disabled}
      aria-label={label}
      title={tooltip ? undefined : model.attrs.title}
      aria-pressed={pressed}
      aria-describedby={model.attrs["aria-describedby"]}
    >
      <Icon name={icon} size={iconSizeForControl(size)} />
      {model.hint ? (
        <span className="ui-button-hint" id={model.hint.id} hidden>
          {model.hint.text}
        </span>
      ) : null}
    </button>
  );
  if (!tooltip) return button;
  return (
    <Tooltip
      text={disabled && disabledReason ? disabledReason : label}
      placement={tooltip}
    >
      {button}
    </Tooltip>
  );
}
