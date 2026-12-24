import {
  useId,
  type MouseEventHandler,
  type PointerEventHandler,
  type ReactNode,
  type Ref,
} from "react";
import { Icon } from "../../components/Icon";
import { Tooltip } from "../../components/Popover";
import { buttonModel, iconButtonModel } from "../../core/uiButtonModel";

export interface ToolbarControlProps {
  label: string;
  icon?: string;
  /** Text next to the icon. Icon-only otherwise. */
  showLabel?: boolean;
  shortcut?: string;
  /** Tooltip text when it is not the label (plus shortcut). */
  tooltip?: string;
  /** Destructive: red text and icon. */
  danger?: boolean;
  /** Visual selected state (bold is on, the cursor is in a table). */
  active?: boolean;
  /** Announce `active` as a toggle (`aria-pressed`). */
  toggle?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  /** Trailing chevron: the control opens a menu. */
  caret?: boolean;
  /** Opens a menu but draws no chevron (the ⋯ trigger). */
  popup?: boolean;
  expanded?: boolean;
  className?: string;
  id?: string;
  buttonRef?: Ref<HTMLButtonElement>;
  /** Drawn after the icon, e.g. the colour underline. */
  adornment?: ReactNode;
  /**
   * Static copy for width measurement: no tooltip, no item id attribute, not
   * focusable. Event handlers are ignored.
   */
  probe?: boolean;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  onPointerDown?: PointerEventHandler<HTMLButtonElement>;
  onPointerUp?: PointerEventHandler<HTMLButtonElement>;
  onPointerLeave?: PointerEventHandler<HTMLButtonElement>;
}

/** "Bold (⌘B)", or the reason while disabled (FR-008). */
export function toolbarTooltip(
  props: Pick<
    ToolbarControlProps,
    "label" | "shortcut" | "tooltip" | "disabled" | "disabledReason"
  >,
): string {
  if (props.disabled && props.disabledReason) return props.disabledReason;
  const text = props.tooltip ?? props.label;
  return props.shortcut ? `${text} (${props.shortcut})` : text;
}

/**
 * One toolbar button. Built from the shared button models so height, hover and
 * pressed styles match every other control (28px, `--control-h-md`), with the
 * shared `Tooltip` instead of a native title.
 */
export function ToolbarControl(props: ToolbarControlProps) {
  const {
    label,
    icon,
    showLabel,
    danger,
    active,
    toggle,
    disabled,
    disabledReason,
    caret,
    popup,
    expanded,
    className,
    id,
    buttonRef,
    adornment,
    probe,
  } = props;
  const hintId = useId();
  const labelled = Boolean(showLabel);
  const extraClass = [
    "toolbar-control",
    caret ? "toolbar-control-menu" : "",
    id ? `toolbar-item-${id}` : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  const model = labelled
    ? buttonModel({
        variant: danger ? "danger" : "ghost",
        size: "md",
        pressed: active ? true : undefined,
        disabled,
        disabledReason,
        hintId,
        extraClass,
      })
    : iconButtonModel({
        label,
        size: "md",
        danger,
        pressed: active ? true : undefined,
        disabled,
        disabledReason,
        hintId,
        extraClass,
      });

  const button = (
    <button
      ref={probe ? undefined : buttonRef}
      type="button"
      className={model.className}
      disabled={model.disabled}
      tabIndex={probe ? -1 : undefined}
      aria-label={label}
      aria-pressed={toggle ? Boolean(active) : undefined}
      aria-haspopup={caret || popup ? "menu" : undefined}
      aria-expanded={caret || popup ? Boolean(expanded) : undefined}
      aria-describedby={probe ? undefined : model.attrs["aria-describedby"]}
      data-toolbar-item={probe ? undefined : id}
      onMouseDown={probe ? undefined : (e) => e.preventDefault()}
      onClick={probe ? undefined : props.onClick}
      onPointerDown={probe ? undefined : props.onPointerDown}
      onPointerUp={probe ? undefined : props.onPointerUp}
      onPointerLeave={probe ? undefined : props.onPointerLeave}
    >
      {icon ? <Icon name={icon} size={20} /> : null}
      {adornment}
      {labelled ? <span className="ui-button-label">{label}</span> : null}
      {caret ? <Icon name="chevron-down" size={12} /> : null}
      {model.hint && !probe ? (
        <span className="ui-button-hint" id={model.hint.id} hidden>
          {model.hint.text}
        </span>
      ) : null}
    </button>
  );

  if (probe) return button;
  return (
    <Tooltip text={toolbarTooltip(props)} placement="bottom">
      {button}
    </Tooltip>
  );
}
