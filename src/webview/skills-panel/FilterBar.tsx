/**
 * FilterBar.tsx — the Skills Library filter row (category on narrow widths,
 * source, lifecycle, risk, audience, Add source, Clear filters) and the
 * banners at the top of `main`. Search lives in the page header and Installed
 * is a rail row. Split out of `SkillsLibraryApp.tsx`; it holds no state of its
 * own (spec 162).
 */

import { Button } from "../components/Button";
import { Select } from "../components/Field";
import type { CatalogSkill, SkillsSnapshot } from "../../shared/skillsLibrary";
import { CategorySelect, type CategoryRailProps } from "./CategoryRail";
import {
  ANY,
  hasActiveFilters,
  isOpenableUrl,
  valueOptions,
  type SkillFilters,
} from "./skillsModel";

/** Sources whose skills can't be read: hidden from the Source filter. */
const HIDDEN_SOURCE_STATUSES: ReadonlySet<string> = new Set([
  "no-access",
  "not-found",
  "signed-out",
]);
const MANAGE_SOURCES = "__manage-sources__";

type SelectKey = "source" | "lifecycle" | "risk" | "audience";

export interface SkillFilterRowProps {
  filters: SkillFilters;
  /** The category Clear filters checks (not the rail's Installed view). */
  category: string;
  onFilter: <K extends keyof SkillFilters>(
    key: K,
    value: SkillFilters[K],
  ) => void;
  onClear: () => void;
  snapshot: SkillsSnapshot | null;
  skills: CatalogSkill[];
  railProps: CategoryRailProps;
  onAddSource: () => void;
  onManageSources: () => void;
}

export function SkillFilterRow(props: SkillFilterRowProps) {
  const { filters, snapshot, skills } = props;
  const sources = snapshot?.sources ?? [];

  const filterSelect = (
    key: SelectKey,
    label: string,
    anyLabel: string,
    options: Array<{ value: string; label: string }>,
  ) => (
    <label
      className={
        filters[key] !== ANY
          ? "skills-inline-field is-active"
          : "skills-inline-field"
      }
    >
      <span>{label}</span>
      <Select
        size="sm"
        aria-label={label}
        value={filters[key]}
        options={[{ value: ANY, label: anyLabel }, ...options]}
        onChange={(e) => {
          if (e.target.value === MANAGE_SOURCES) props.onManageSources();
          else props.onFilter(key, e.target.value);
        }}
      />
    </label>
  );

  const sourceOptions = sources
    .filter((s) => !HIDDEN_SOURCE_STATUSES.has(s.status))
    .map((s) => ({ value: s.id, label: s.label }));
  if (sources.some((s) => s.removable)) {
    sourceOptions.push({ value: MANAGE_SOURCES, label: "Manage sources…" });
  }

  return (
    <div className="skills-filters">
      <CategorySelect {...props.railProps} />
      {filters.installedOnly ? null : (
        <>
          {filterSelect("source", "Source", "All", sourceOptions)}
          <Button
            variant="ghost"
            size="sm"
            iconStart="add"
            onClick={props.onAddSource}
          >
            Add source
          </Button>
          {filterSelect(
            "lifecycle",
            "Lifecycle",
            "Any",
            valueOptions(skills, (s) => s.lifecycle, "No lifecycle"),
          )}
          {filterSelect(
            "risk",
            "Risk",
            "Any",
            valueOptions(skills, (s) => s.risk, "Risk not set"),
          )}
          {filterSelect(
            "audience",
            "Audience",
            "Any",
            valueOptions(skills, (s) => s.audience, "Not set"),
          )}
          {hasActiveFilters(filters, props.category) ? (
            <Button variant="ghost" size="sm" onClick={props.onClear}>
              Clear filters
            </Button>
          ) : null}
        </>
      )}
    </div>
  );
}

export interface SkillBannersProps {
  snapshot: SkillsSnapshot | null;
  offline: boolean;
  onRefresh: () => void;
  onOpenUrl: (url: string) => void;
}

/** No-access and offline banners, shown at the top of `main`. */
export function SkillBanners(props: SkillBannersProps) {
  const sources = props.snapshot?.sources ?? [];
  return (
    <>
      {sources
        .filter((s) => s.status === "no-access")
        .map((s) => (
          <div key={s.id} className="skills-banner">
            <span>{`No access to ${s.label}. Its skills are hidden.`}</span>
            {isOpenableUrl(s.repoUrl) ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => props.onOpenUrl(s.repoUrl)}
              >
                Request access
              </Button>
            ) : null}
          </div>
        ))}
      {props.offline ? (
        <div className="skills-banner" role="status">
          <span>
            Can't reach GitHub. Showing the cached catalog; adding skills is
            paused.
          </span>
          <Button variant="secondary" size="sm" onClick={props.onRefresh}>
            Retry
          </Button>
        </div>
      ) : null}
    </>
  );
}
