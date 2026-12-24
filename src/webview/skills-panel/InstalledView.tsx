/**
 * InstalledView.tsx — S6: skills in the workspace and global folders.
 * Only Flow-added rows get Update and Remove; built-in and unknown rows are
 * listed read-only.
 */

import { useState } from "react";
import { Badge } from "../components/Badge";
import { Button } from "../components/Button";
import { Select } from "../components/Field";
import { EmptyState } from "../components/EmptyState";
import type { CatalogSkill, InstalledSkill } from "../../shared/skillsLibrary";

export interface InstalledViewProps {
  installed: InstalledSkill[];
  skills: CatalogSkill[];
  /** The panel header search; filters rows by name. */
  query: string;
  busyId: string | null;
  /** Why updating is unavailable (offline), or null. */
  updateDisabledReason: string | null;
  onUpdate: (item: InstalledSkill) => void;
  onRemove: (item: InstalledSkill) => void;
}

function sourceOf(item: InstalledSkill, skills: CatalogSkill[]): string {
  if (item.managedBy === "flow-builtin") return "Built in";
  const skill = skills.find((s) => s.id === item.skillId);
  return skill?.sourceLabel ?? "Unknown";
}

function ManagedCell({
  item,
  props,
}: {
  item: InstalledSkill;
  props: InstalledViewProps;
}) {
  if (item.managedBy === "flow-builtin") {
    return <span className="skills-muted">Writing view</span>;
  }
  if (item.managedBy !== "flow") {
    return <span className="skills-muted">Not managed by Flow</span>;
  }
  return (
    <span className="skills-row-actions">
      {item.updateAvailable ? (
        <Button
          size="sm"
          variant="secondary"
          loading={props.busyId === item.id}
          disabled={!!props.updateDisabledReason}
          disabledReason={props.updateDisabledReason ?? undefined}
          onClick={() => props.onUpdate(item)}
        >
          Update
        </Button>
      ) : null}
      <Button
        size="sm"
        variant="danger"
        iconStart="trash"
        aria-label={`Remove ${item.name}`}
        onClick={() => props.onRemove(item)}
      >
        Remove
      </Button>
    </span>
  );
}

export function InstalledView(props: InstalledViewProps) {
  const [where, setWhere] = useState("");
  const rows = props.installed.filter(
    (item) =>
      (where === "" || item.location === where) &&
      item.name.toLowerCase().includes(props.query.trim().toLowerCase()),
  );

  return (
    <div className="skills-installed">
      <div className="skills-installed-head">
        <label className="skills-inline-field">
          <span>Where</span>
          <Select
            size="sm"
            aria-label="Where"
            value={where}
            options={[
              { value: "", label: "All" },
              { value: "workspace", label: "Workspace" },
              { value: "global", label: "Global" },
            ]}
            onChange={(e) => setWhere(e.target.value)}
          />
        </label>
      </div>
      {rows.length === 0 ? (
        <EmptyState icon="package" title="No installed skills match" />
      ) : (
        <table className="skills-table">
          <thead>
            <tr>
              <th scope="col">Skill</th>
              <th scope="col">Where</th>
              <th scope="col">Source</th>
              <th scope="col">Version</th>
              <th scope="col">
                <span className="skills-sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((item) => (
              <tr key={item.id}>
                <th scope="row">
                  <span className="skills-card-name">{item.name}</span>
                  {item.updateAvailable ? (
                    <Badge variant="info" size="sm">
                      {`${item.updateAvailable} available`}
                    </Badge>
                  ) : null}
                </th>
                <td>{item.folderLabel}</td>
                <td>{sourceOf(item, props.skills)}</td>
                <td>{item.version ?? "current"}</td>
                <td>
                  <ManagedCell item={item} props={props} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
