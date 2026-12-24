import { useRef, type KeyboardEvent } from "react";
import {
  nextControlIndex,
  rovingIndex,
  segmentedClass,
  segmentedItemClass,
  type ChoiceOption,
} from "../core/uiControlModel";
import type { ControlSize } from "../core/uiButtonModel";
import { iconSizeForControl } from "../core/uiButtonModel";
import { Icon } from "./Icon";

export interface SegmentedControlProps {
  /** Accessible name of the group. */
  label: string;
  options: ChoiceOption[];
  value: string;
  onChange: (value: string) => void;
  size?: Exclude<ControlSize, "lg">;
  /** Hide the text and show only the icon (the label stays as the accessible name). */
  iconOnly?: boolean;
  disabled?: boolean;
  className?: string;
}

/** One-of-N choice that applies immediately: a radiogroup, not tabs. */
export function SegmentedControl({
  label,
  options,
  value,
  onChange,
  size = "md",
  iconOnly = false,
  disabled = false,
  className,
}: SegmentedControlProps) {
  const ref = useRef<HTMLDivElement>(null);
  const off = options.map((o) => disabled || o.disabled === true);
  const selected = options.findIndex((o) => o.value === value);
  const tabStop = rovingIndex(selected, off);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = ref.current?.querySelectorAll<HTMLElement>("[role=radio]");
    const current = Array.from(items ?? []).findIndex(
      (i) => i === event.target,
    );
    if (current < 0) return;
    const next = nextControlIndex(event.key, current, off, "both");
    if (next === null) return;
    event.preventDefault();
    items?.[next].focus();
    onChange(options[next].value);
  };

  return (
    <div
      ref={ref}
      role="radiogroup"
      aria-label={label}
      className={segmentedClass(size, className)}
      onKeyDown={onKeyDown}
    >
      {options.map((opt, i) => (
        <button
          key={opt.value}
          type="button"
          role="radio"
          aria-checked={i === selected}
          aria-label={iconOnly ? opt.label : undefined}
          title={iconOnly ? opt.label : undefined}
          tabIndex={i === tabStop ? 0 : -1}
          disabled={off[i]}
          className={segmentedItemClass(i === selected, iconOnly)}
          onClick={() => onChange(opt.value)}
        >
          {opt.icon ? (
            <Icon name={opt.icon} size={iconSizeForControl(size)} />
          ) : null}
          {iconOnly ? null : (
            <span className="ui-segmented-label">{opt.label}</span>
          )}
        </button>
      ))}
    </div>
  );
}
