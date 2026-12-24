/**
 * AddSkillDialog.tsx — S4: choose where a skill goes and at which version.
 * Footer: Cancel, then the primary last ("Add skill", or "Add anyway" when
 * the harness warning shows). Progress shows while the host copies files.
 */

import { useState } from "react";
import { Checkbox } from "../components/Checkbox";
import { Dialog } from "../components/Dialog";
import { Field, Select } from "../components/Field";
import { RadioGroup } from "../components/Radio";
import type {
  CatalogSkill,
  GlobalTarget,
  SkillDetail,
  WorkspaceTarget,
} from "../../shared/skillsLibrary";
import type { SkillAddTarget } from "../../shared/payloads/skillsPayloads";
import {
  HARNESS_COPY,
  versionChoices,
  type AddTargetKind,
} from "./SkillDetail";
import {
  defaultGlobalSelection,
  fileCountText,
  formatSize,
  trustLine,
} from "./skillsModel";

export interface AddRequest {
  ref: string;
  target: SkillAddTarget;
}

export interface AddSkillDialogProps {
  skill: CatalogSkill;
  detail: SkillDetail | null;
  workspaceTargets: WorkspaceTarget[];
  globalTargets: GlobalTarget[];
  initialKind: AddTargetKind;
  initialRef: string;
  /** Set for a skill from a source the user added (see `badgeFacts`). */
  customSource?: string | null;
  pending: boolean;
  progress: { done: number; total: number } | null;
  onCancel: () => void;
  onSubmit: (request: AddRequest) => void;
}

export function AddSkillDialog(props: AddSkillDialogProps) {
  const { skill, workspaceTargets, globalTargets } = props;
  const hasWorkspace = workspaceTargets.length > 0;
  const [kind, setKind] = useState<AddTargetKind>(
    hasWorkspace ? props.initialKind : "global",
  );
  const [workspaceUri, setWorkspaceUri] = useState(
    workspaceTargets[0]?.uri ?? "",
  );
  const [folderIds, setFolderIds] = useState<string[]>(() =>
    defaultGlobalSelection(globalTargets),
  );
  const [ref, setRef] = useState(props.initialRef);

  const workspace =
    workspaceTargets.find((t) => t.uri === workspaceUri) ?? workspaceTargets[0];
  const harnessWarning =
    kind === "workspace" &&
    !!workspace &&
    skill.needsHarness &&
    !workspace.harnessPresent;
  const noneTicked = kind === "global" && folderIds.length === 0;

  const options = [
    ...(hasWorkspace && workspace
      ? [
          {
            value: "workspace",
            label: "This workspace",
            hint: `${workspace.name}/${workspace.skillFolder}/${skill.name}/ · Read by OpenCode and VS Code's agent. Commit it to share with your team.`,
          },
        ]
      : []),
    {
      value: "global",
      label: "My global folders",
      hint: "Available in every workspace on this machine.",
    },
  ];

  const toggle = (id: string, on: boolean): void =>
    setFolderIds((ids) => (on ? [...ids, id] : ids.filter((x) => x !== id)));

  const submit = (): void => {
    const target: SkillAddTarget =
      kind === "workspace" && workspace
        ? { kind: "workspace", workspaceUri: workspace.uri }
        : { kind: "global", folderIds };
    props.onSubmit({ ref, target });
  };

  const pendingLabel = props.progress
    ? `Adding… ${props.progress.done} of ${props.progress.total} files`
    : "Adding…";

  return (
    <Dialog
      open
      title={`Add ${skill.name}`}
      onCancel={props.onCancel}
      pending={props.pending}
      pendingLabel={pendingLabel}
      primary={{
        label: harnessWarning ? "Add anyway" : "Add skill",
        onClick: submit,
        disabled: noneTicked,
        disabledReason: noneTicked
          ? "Tick at least one global folder."
          : undefined,
      }}
    >
      <p className="skills-dialog-lead">
        {`Copies ${fileCountText(skill.fileCount)} (${formatSize(skill.sizeBytes)}). Flow never runs skill files; your agent reads them.`}
      </p>
      <p className="skills-muted">{trustLine(skill)}</p>
      {props.customSource ? (
        <p className="skills-muted">
          {`This skill comes from ${props.customSource.split(" · ")[0]}, a source you added. Flow hasn't reviewed it.`}
        </p>
      ) : null}
      {harnessWarning ? (
        <div className="skills-callout" role="note">
          {HARNESS_COPY}
        </div>
      ) : null}
      {workspaceTargets.length > 1 ? (
        <Field label="Workspace folder">
          <Select
            value={workspaceUri}
            options={workspaceTargets.map((t) => ({
              value: t.uri,
              label: t.name,
            }))}
            onChange={(e) => setWorkspaceUri(e.target.value)}
          />
        </Field>
      ) : null}
      <RadioGroup
        legend="Add to"
        value={kind}
        options={options}
        onChange={(v) => setKind(v as AddTargetKind)}
      />
      {kind === "global" ? (
        <div
          className="skills-global-list"
          role="group"
          aria-label="Global folders"
        >
          {globalTargets.map((t) => (
            <Checkbox
              key={t.id}
              label={t.label}
              hint={t.exists ? "exists" : "not found"}
              checked={folderIds.includes(t.id)}
              onChange={(e) => toggle(t.id, e.target.checked)}
            />
          ))}
        </div>
      ) : null}
      <Field label="Version">
        <Select
          value={ref}
          options={versionChoices(props.detail)}
          onChange={(e) => setRef(e.target.value)}
        />
      </Field>
    </Dialog>
  );
}
