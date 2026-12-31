/**
 * homeSnapshot.ts: assembles the Flow Home snapshot and its action map from
 * plain sources (spec 160, one-column panel Spec 246). Pure:
 * `homeSources.ts` reads the world and fills `HomeSources`.
 */

import type { GraphStatus, LogSeverity } from "../../services/flowStatusState";
import type { HomeSnapshot } from "../../shared/payloads/homePayloads";
import { STATUS_COMMANDS } from "../flowStatusModel";
import {
  buildLeftPanelModel,
  type HomeCommentInput,
} from "./homeLeftPanelModel";
import type { HomeDocInput } from "./homePipelineModel";
import { buildNoteModel, type NoteModelInput } from "./homeNoteModel";
import {
  createActionRegistry,
  registerCommand,
  type HomeCommand,
} from "./homeRows";
import { buildShareModel, type ShareModelInput } from "./homeShareModel";
import { buildSetupModel, type SetupModelInput } from "./homeSetupModel";
import {
  buildWorkspaceModel,
  type WorkspaceModelInput,
} from "./homeWorkspaceModel";

export interface HomeSources {
  hasFolder: boolean;
  shareEnabled: boolean;
  skillsMarketplaceEnabled: boolean;
  /** Workspace trust: false in Restricted Mode. */
  restricted?: boolean;
  note: NoteModelInput;
  /** Null without a workspace folder. */
  workspace: Omit<WorkspaceModelInput, "graph"> | null;
  /** Null without a workspace folder. */
  share: ShareModelInput | null;
  setup: SetupModelInput;
  /** Index phase and error, for the state line and badge. */
  graphStatus: Pick<GraphStatus, "phase" | "errorMessage">;
  logSeverity?: LogSeverity;
  workspacePath?: string;
  docs?: readonly HomeDocInput[];
  comments?: readonly HomeCommentInput[];
}

export function buildHomeSnapshot(sources: HomeSources): {
  snapshot: HomeSnapshot;
  actions: Map<string, HomeCommand>;
} {
  const registry = createActionRegistry();
  const note = buildNoteModel(sources.note, registry);
  const workspace = sources.workspace
    ? buildWorkspaceModel(
        { ...sources.workspace, graph: sources.setup.graph },
        registry,
      )
    : null;
  const share = sources.shareEnabled
    ? buildShareModel(sources.share, registry)
    : null;
  const setup = buildSetupModel(sources.setup, registry);
  const settingsActionId = registerCommand(
    registry,
    "settings",
    STATUS_COMMANDS.openSettings,
  );
  const showLogActionId = registerCommand(
    registry,
    "showLog",
    STATUS_COMMANDS.showLog,
  );
  const left = buildLeftPanelModel(
    {
      hasFolder: sources.hasFolder,
      restricted: sources.restricted === true,
      graphStatus: sources.graphStatus,
      note,
      workspace,
      share,
      skillsMarketplaceEnabled: sources.skillsMarketplaceEnabled,
      settingsActionId,
      showLogActionId,
      workspacePath: sources.workspacePath ?? "",
      docs: sources.docs ?? [],
      comments: sources.comments ?? [],
    },
    registry,
  );

  const snapshot: HomeSnapshot = {
    hasFolder: sources.hasFolder,
    note,
    workspace,
    share,
    setup,
    left,
    settingsActionId,
    showLogActionId,
  };
  return { snapshot, actions: new Map(registry.entries()) };
}
