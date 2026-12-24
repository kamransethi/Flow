/**
 * Messages between the Skills Library panel and the extension host
 * (spec 157). Spread into `MessageType` and the payload maps in
 * `src/shared/messageTypes.ts`; `harness/checks/lint-message-contracts.js` reads the
 * webview→host map below as part of the contract.
 */

import type { SkillDetail, SkillsSnapshot } from "../skillsLibrary";
import type { SavedSkillFilters } from "../skillsLibraryFilters";

export const SKILLS_MESSAGE_TYPES = {
  SKILLS_READY: "skillsReady",
  SKILLS_REFRESH: "skillsRefresh",
  SKILLS_DETAIL_REQUEST: "skillsDetailRequest",
  SKILLS_ADD: "skillsAdd",
  SKILLS_UPDATE: "skillsUpdate",
  SKILLS_REMOVE: "skillsRemove",
  SKILLS_OPEN_URL: "skillsOpenUrl",
  SKILLS_SHOW_OUTPUT: "skillsShowOutput",
  SKILLS_ADD_SOURCE: "skillsAddSource",
  SKILLS_REMOVE_SOURCE: "skillsRemoveSource",
  SKILLS_OPEN_ADD_SOURCE: "skillsOpenAddSource",
  SKILLS_SET_FILTERS: "skillsSetFilters",
  SKILLS_SNAPSHOT: "skillsSnapshot",
  SKILLS_DETAIL: "skillsDetail",
  SKILLS_OP_RESULT: "skillsOpResult",
  SKILLS_PROGRESS: "skillsProgress",
} as const;

export type SkillAddTarget =
  | { kind: "workspace"; workspaceUri: string }
  | { kind: "global"; folderIds: string[] };

export interface SkillAddPayload {
  requestId: string;
  skillId: string;
  /** Tag (`name@v1.0.0`) or the source's default branch. */
  ref: string;
  target: SkillAddTarget;
  /** The user confirmed replacing folders Flow didn't add. */
  replace: boolean;
}

/** Which settings level a custom source is saved to. */
export type SkillSourceScope = "workspace" | "user";

export type SkillOpResultPayload =
  | {
      requestId: string;
      ok: true;
      message: string;
      /** Set when a source was added: the library selects it. */
      sourceId?: string;
    }
  | {
      requestId: string;
      ok: false;
      message: string;
      /** Folders that exist and weren't added by Flow; the user can confirm. */
      conflicts?: string[];
    };

export type SkillsWebviewToHostPayloads = {
  [SKILLS_MESSAGE_TYPES.SKILLS_READY]: Record<string, never>;
  [SKILLS_MESSAGE_TYPES.SKILLS_REFRESH]: Record<string, never>;
  [SKILLS_MESSAGE_TYPES.SKILLS_DETAIL_REQUEST]: { skillId: string };
  [SKILLS_MESSAGE_TYPES.SKILLS_ADD]: SkillAddPayload;
  [SKILLS_MESSAGE_TYPES.SKILLS_UPDATE]: {
    requestId: string;
    installedId: string;
  };
  [SKILLS_MESSAGE_TYPES.SKILLS_REMOVE]: {
    requestId: string;
    installedId: string;
  };
  [SKILLS_MESSAGE_TYPES.SKILLS_OPEN_URL]: { url: string };
  [SKILLS_MESSAGE_TYPES.SKILLS_SHOW_OUTPUT]: Record<string, never>;
  [SKILLS_MESSAGE_TYPES.SKILLS_ADD_SOURCE]: {
    requestId: string;
    /** `[host/]owner/repo[/path][#branch]` (see `skillSourceSpec.ts`). */
    spec: string;
    scope: SkillSourceScope;
  };
  [SKILLS_MESSAGE_TYPES.SKILLS_REMOVE_SOURCE]: {
    requestId: string;
    sourceId: string;
  };
  [SKILLS_MESSAGE_TYPES.SKILLS_SET_FILTERS]: { filters: SavedSkillFilters };
};

export type SkillsHostToWebviewPayloads = {
  [SKILLS_MESSAGE_TYPES.SKILLS_SNAPSHOT]: SkillsSnapshot;
  [SKILLS_MESSAGE_TYPES.SKILLS_DETAIL]: SkillDetail;
  [SKILLS_MESSAGE_TYPES.SKILLS_OP_RESULT]: SkillOpResultPayload;
  [SKILLS_MESSAGE_TYPES.SKILLS_OPEN_ADD_SOURCE]: Record<string, never>;
  [SKILLS_MESSAGE_TYPES.SKILLS_PROGRESS]: {
    requestId: string;
    done: number;
    total: number;
  };
};
