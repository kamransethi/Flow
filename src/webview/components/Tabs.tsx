import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { iconSizeForControl } from "../core/uiButtonModel";
import {
  nextControlIndex,
  rovingIndex,
  tabClass,
  tabsClass,
  type ChoiceOption,
} from "../core/uiControlModel";
import type { ControlSize } from "../core/uiButtonModel";
import { Icon } from "./Icon";

/** A tab; `badge` is rendered after the label (count, dot). */
export interface TabItem extends ChoiceOption {
  badge?: ReactNode;
}

export interface TabsProps {
  /** Accessible name of the tab list. */
  label: string;
  tabs: TabItem[];
  value: string;
  onChange: (value: string) => void;
  size?: Exclude<ControlSize, "lg">;
  /**
   * Content of the selected tab. When given, a tabpanel wired to the selected
   * tab is rendered; omit it when the page swaps content itself.
   */
  children?: ReactNode;
  className?: string;
}

export function Tabs({
  label,
  tabs,
  value,
  onChange,
  size = "md",
  children,
  className,
}: TabsProps) {
  const base = useId();
  const ref = useRef<HTMLDivElement>(null);
  const off = tabs.map((t) => t.disabled === true);
  const selected = tabs.findIndex((t) => t.value === value);
  const tabStop = rovingIndex(selected, off);
  const tabId = (v: string) => `${base}-tab-${v}`;
  const panelId = (v: string) => `${base}-panel-${v}`;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = ref.current?.querySelectorAll<HTMLElement>("[role=tab]");
    const current = Array.from(items ?? []).findIndex(
      (i) => i === event.target,
    );
    if (current < 0) return;
    const next = nextControlIndex(event.key, current, off, "horizontal");
    if (next === null) return;
    event.preventDefault();
    items?.[next].focus();
    onChange(tabs[next].value);
  };

  return (
    <div className={className}>
      <div
        ref={ref}
        role="tablist"
        aria-label={label}
        className={tabsClass(size)}
        onKeyDown={onKeyDown}
      >
        {tabs.map((tab, i) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            id={tabId(tab.value)}
            aria-selected={i === selected}
            aria-controls={
              children !== undefined && i === selected
                ? panelId(tab.value)
                : undefined
            }
            tabIndex={i === tabStop ? 0 : -1}
            disabled={off[i]}
            className={tabClass(i === selected)}
            onClick={() => onChange(tab.value)}
          >
            {tab.icon ? (
              <Icon name={tab.icon} size={iconSizeForControl(size)} />
            ) : null}
            <span className="ui-tab-label">{tab.label}</span>
            {tab.badge}
          </button>
        ))}
      </div>
      {children !== undefined && selected >= 0 ? (
        <div
          role="tabpanel"
          id={panelId(value)}
          aria-labelledby={tabId(value)}
          className="ui-tab-panel"
          tabIndex={0}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}
