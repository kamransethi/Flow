/**
 * CategoryRail.tsx — the Skills Library left rail (the shared SideNav, the
 * Settings look) and its Category select twin for narrow panels (CSS shows
 * one or the other). Rows: All skills and Installed, then the categories
 * with counts that follow the active filters.
 */

import { Select } from "../components/Field";
import { SideNav, type SideNavGroup } from "../components/SideNav";
import {
  ALL_CATEGORIES,
  skillCountText,
  type CategoryCount,
} from "./skillsModel";

/** Rail value of the Installed view; never a catalog category name. */
export const INSTALLED_VIEW = "__installed__";

export interface CategoryRailProps {
  total: number;
  installedCount: number;
  counts: CategoryCount[];
  /** A category, ALL_CATEGORIES or INSTALLED_VIEW. */
  value: string;
  onChange: (value: string) => void;
}

function railGroups(props: CategoryRailProps): SideNavGroup[] {
  const row = (id: string, label: string, count: number, icon?: string) => ({
    id,
    label,
    icon,
    count,
    ariaLabel: `${label}, ${skillCountText(count)}`,
  });
  const groups: SideNavGroup[] = [
    {
      items: [
        row(ALL_CATEGORIES, "All skills", props.total, "library"),
        row(INSTALLED_VIEW, "Installed", props.installedCount, "check-all"),
      ],
    },
  ];
  if (props.counts.length > 0) {
    groups.push({
      heading: "Categories",
      items: props.counts.map((c) => ({
        ...row(c.category, c.category, c.count),
        muted: c.count === 0,
      })),
    });
  }
  return groups;
}

export function CategoryRail(props: CategoryRailProps) {
  return (
    <SideNav
      label="Skills Library sections"
      className="skills-rail"
      groups={railGroups(props)}
      activeId={props.value}
      onSelect={props.onChange}
    />
  );
}

export function CategorySelect(props: CategoryRailProps) {
  return (
    <label className="skills-inline-field skills-category-select">
      <span>Show</span>
      <Select
        size="sm"
        aria-label="Show"
        value={props.value}
        options={railGroups(props).flatMap((group) =>
          group.items.map((item) => ({
            value: item.id,
            label: `${item.label} (${item.count ?? 0})`,
          })),
        )}
        onChange={(e) => props.onChange(e.target.value)}
      />
    </label>
  );
}
