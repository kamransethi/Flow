/**
 * SkillFlowDialogs.tsx — the Add / Update / Remove flow as one state
 * machine (`SkillFlow`) and the confirmations it shows: S5a high risk
 * (primary blue), S5b replace folder and Remove (solid red), X4 failure.
 */

import { Dialog } from "../components/Dialog";
import type {
  CatalogSkill,
  InstalledSkill,
  SkillDetail,
  WorkspaceTarget,
  GlobalTarget,
} from "../../shared/skillsLibrary";
import type { SkillAddPayload } from "../../shared/payloads/skillsPayloads";
import { AddSkillDialog, type AddRequest } from "./AddSkillDialog";
import type { AddTargetKind } from "./SkillDetail";

export type RetryAction =
  | { type: "add"; skill: CatalogSkill; payload: SkillAddPayload }
  | { type: "update"; item: InstalledSkill }
  | { type: "remove"; item: InstalledSkill };

export type SkillFlow =
  | { stage: "none" }
  | { stage: "risk"; skill: CatalogSkill; kind: AddTargetKind }
  | {
      stage: "form";
      skill: CatalogSkill;
      kind: AddTargetKind;
      /** Set while the host is adding. */
      requestId: string | null;
      payload: SkillAddPayload | null;
      progress: { done: number; total: number } | null;
    }
  | {
      stage: "replace";
      skill: CatalogSkill;
      payload: SkillAddPayload;
      conflicts: string[];
      requestId: string | null;
    }
  | { stage: "remove"; item: InstalledSkill; requestId: string | null }
  | { stage: "error"; title: string; message: string; retry: RetryAction };

export const NO_FLOW: SkillFlow = { stage: "none" };

export interface SkillFlowDialogsProps {
  flow: SkillFlow;
  detail: SkillDetail | null;
  versionRef: string;
  customSource?: string | null;
  workspaceTargets: WorkspaceTarget[];
  globalTargets: GlobalTarget[];
  onClose: () => void;
  onRiskConfirmed: () => void;
  onViewFiles: () => void;
  onAddSubmit: (request: AddRequest) => void;
  onReplaceConfirmed: () => void;
  onRemoveConfirmed: () => void;
  onRetry: (retry: RetryAction) => void;
  onShowOutput: () => void;
}

export function SkillFlowDialogs(props: SkillFlowDialogsProps) {
  const { flow } = props;
  switch (flow.stage) {
    case "none":
      return null;
    case "risk": {
      const tools = flow.skill.allowedTools;
      return (
        <Dialog
          open
          size="sm"
          title="Add a high-risk skill?"
          onCancel={props.onClose}
          secondary={{ label: "View files", onClick: props.onViewFiles }}
          primary={{ label: "Add skill", onClick: props.onRiskConfirmed }}
        >
          <p>{`${flow.skill.name} is rated ${flow.skill.risk ?? "high"} risk by its owner.`}</p>
          {tools ? (
            <>
              <p>It can use:</p>
              <ul className="skills-dialog-list">
                {tools
                  .split(/[,\s]+/)
                  .filter(Boolean)
                  .map((tool) => (
                    <li key={tool}>{tool}</li>
                  ))}
              </ul>
            </>
          ) : null}
          <p className="skills-muted">
            Check the files before you ask your agent to use it.
          </p>
        </Dialog>
      );
    }
    case "form":
      return (
        <AddSkillDialog
          skill={flow.skill}
          detail={props.detail}
          workspaceTargets={props.workspaceTargets}
          globalTargets={props.globalTargets}
          initialKind={flow.kind}
          initialRef={props.versionRef}
          customSource={props.customSource}
          pending={flow.requestId !== null}
          progress={flow.progress}
          onCancel={props.onClose}
          onSubmit={props.onAddSubmit}
        />
      );
    case "replace":
      return (
        <Dialog
          open
          size="sm"
          title="Replace existing folder?"
          onCancel={props.onClose}
          pending={flow.requestId !== null}
          pendingLabel="Replacing…"
          destructive={{
            confirmLabel: "Replace folder",
            onClick: props.onReplaceConfirmed,
          }}
        >
          <p>
            {`${flow.conflicts.join(", ")} already ${flow.conflicts.length === 1 ? "exists" : "exist"} and ${flow.conflicts.length === 1 ? "was" : "were"} not added by Flow. Replacing deletes its files, including any local edits.`}
          </p>
          <p className="skills-muted">
            To keep both, cancel and rename the existing folder.
          </p>
        </Dialog>
      );
    case "remove":
      return (
        <Dialog
          open
          size="sm"
          title={`Remove ${flow.item.name}?`}
          onCancel={props.onClose}
          pending={flow.requestId !== null}
          pendingLabel="Removing…"
          destructive={{
            confirmLabel: "Remove skill",
            onClick: props.onRemoveConfirmed,
          }}
        >
          <p>{`Deletes ${flow.item.folderLabel}/${flow.item.name}/. Your agent can no longer use it.`}</p>
        </Dialog>
      );
    case "error":
      return (
        <Dialog
          open
          size="sm"
          title={flow.title}
          onCancel={props.onClose}
          cancelLabel="Close"
          secondary={{ label: "Show output", onClick: props.onShowOutput }}
          primary={{ label: "Retry", onClick: () => props.onRetry(flow.retry) }}
        >
          <p>{flow.message}</p>
        </Dialog>
      );
  }
}
