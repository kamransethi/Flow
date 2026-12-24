/**
 * SideNav.tsx — the tinted left rail shared by full-page panels (Settings
 * sections, Skills Library categories). A `<nav>` of buttons; the active one
 * carries `aria-current="page"`. Groups may carry a small heading; counts sit
 * on the right. Styles: shared/ui/side-nav.css.
 */

import { memo, useId } from "react";
import { Icon } from "./Icon";

export interface SideNavItem {
  id: string;
  label: string;
  /** Codicon name; omit for a text-only row. */
  icon?: string;
  /** Shown muted on the right. */
  count?: number;
  /** Dims the row (still selectable), e.g. a category with no matches. */
  muted?: boolean;
  /** Accessible name when it should say more than the label. */
  ariaLabel?: string;
}

export interface SideNavGroup {
  heading?: string;
  items: SideNavItem[];
}

export interface SideNavProps {
  /** Accessible name of the `<nav>`. */
  label: string;
  groups: SideNavGroup[];
  activeId: string;
  onSelect: (id: string) => void;
  /** Extra class on the rail, for panel-specific layout. */
  className?: string;
}

function SideNavButton({
  item,
  active,
  onSelect,
}: {
  item: SideNavItem;
  active: boolean;
  onSelect: (id: string) => void;
}) {
  const classes = ["ui-side-nav-item"];
  if (item.muted) classes.push("is-muted");
  return (
    <button
      type="button"
      className={classes.join(" ")}
      aria-current={active ? "page" : undefined}
      aria-label={item.ariaLabel}
      onClick={() => onSelect(item.id)}
    >
      {item.icon ? (
        <span className="ui-side-nav-icon">
          <Icon name={item.icon} size={16} />
        </span>
      ) : null}
      <span className="ui-side-nav-label">{item.label}</span>
      {item.count !== undefined ? (
        <span className="ui-side-nav-count">{item.count}</span>
      ) : null}
    </button>
  );
}

export const SideNav = memo(function SideNav({
  label,
  groups,
  activeId,
  onSelect,
  className,
}: SideNavProps) {
  const baseId = useId();
  return (
    <div className={className ? `ui-side-nav ${className}` : "ui-side-nav"}>
      <nav className="ui-side-nav-list" aria-label={label}>
        {groups.map((group, index) => {
          const buttons = group.items.map((item) => (
            <SideNavButton
              key={item.id || "_"}
              item={item}
              active={item.id === activeId}
              onSelect={onSelect}
            />
          ));
          if (!group.heading)
            return (
              <div key={index} className="ui-side-nav-group">
                {buttons}
              </div>
            );
          const headingId = `${baseId}-g${index}`;
          return (
            <div
              key={index}
              role="group"
              aria-labelledby={headingId}
              className="ui-side-nav-group"
            >
              <div className="ui-side-nav-heading" id={headingId}>
                {group.heading}
              </div>
              {buttons}
            </div>
          );
        })}
      </nav>
    </div>
  );
});
