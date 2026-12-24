import type { ReactNode } from "react";
import {
  badgeClass,
  chipRemoveLabel,
  CHIP_REMOVE_ICON,
  type BadgeSize,
  type BadgeVariant,
} from "../core/uiButtonModel";
import { Icon } from "./Icon";

export interface BadgeProps {
  variant?: BadgeVariant;
  size?: BadgeSize;
  children?: ReactNode;
}

export function Badge({ variant, size, children }: BadgeProps) {
  return <span className={badgeClass(variant, size, "badge")}>{children}</span>;
}

export interface ChipProps {
  label: string;
  variant?: BadgeVariant;
  size?: BadgeSize;
  /** Highlighted, for a chip that acts as a filter or choice. */
  selected?: boolean;
  /** Presence makes the chip removable. */
  onRemove?: () => void;
  /** Accessible name of the remove button; defaults to "Remove <label>". */
  removeLabel?: string;
}

export function Chip({
  label,
  variant,
  size,
  selected,
  onRemove,
  removeLabel,
}: ChipProps) {
  const text = chipRemoveLabel(label, removeLabel);
  return (
    <span
      className={badgeClass(variant, size, "chip", undefined, selected)}
      data-selected={selected ? "true" : undefined}
    >
      <span className="ui-chip-label">{label}</span>
      {onRemove ? (
        <button
          type="button"
          className="ui-chip-remove"
          aria-label={text}
          title={text}
          onClick={onRemove}
        >
          <Icon name={CHIP_REMOVE_ICON} size={14} />
        </button>
      ) : null}
    </span>
  );
}
