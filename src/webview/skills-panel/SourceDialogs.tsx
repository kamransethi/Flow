/**
 * SourceDialogs.tsx — the Add skill source and Manage sources dialogs of the
 * Skills Library panel (spec 162). Both are `DialogSystem.openForm` dialogs.
 * Results come back through `SKILLS_OP_RESULT`; `resolveSourceResult` hands
 * them to the dialog that is waiting, so a failed probe keeps the dialog open
 * with the host's message in its status line.
 */

import { DialogSystem } from "../core/dialogSystem";
import { createButton } from "../core/uiDomButtons";
import { createList, createListRow } from "../core/uiDomList";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import type {
  SkillOpResultPayload,
  SkillSourceScope,
} from "../../shared/payloads/skillsPayloads";
import type { SkillSourceInfo } from "../../shared/skillsLibrary";
import {
  DEFAULT_SKILL_SOURCE_HOST,
  DEFAULT_SKILLS_PATH,
  customSkillSourceId,
  formatSkillSourceSpec,
  parseRepoInput,
  parseSkillSourceSpec,
} from "../../shared/skillSourceSpec";
import { nextRequestId } from "./skillsModel";

export interface SourceFormValues {
  repo: string;
  path: string;
  branch: string;
  host: string;
}

export type BuiltSourceSpec =
  { spec: string; id: string } | { errors: Record<string, string> };

/** The field a validation message belongs to. */
function fieldOf(error: string): string {
  if (/^Folder/.test(error)) return "path";
  if (/^Branch/.test(error)) return "branch";
  if (/^Host/.test(error)) return "host";
  return "repo";
}

/**
 * Combine the four text fields into one spec. A pasted URL fills host, folder
 * and branch; a field the user filled in wins over the URL.
 */
export function buildSourceSpec(v: SourceFormValues): BuiltSourceSpec {
  const repo = parseRepoInput(v.repo);
  if ("error" in repo) return { errors: { repo: repo.error } };
  const host = v.host.trim() || repo.host;
  const path = v.path.trim() || repo.skillsPath || DEFAULT_SKILLS_PATH;
  const branch = v.branch.trim() || repo.branch;
  const checked = parseSkillSourceSpec(
    `${host}/${repo.owner}/${repo.repo}/${path}${branch ? `#${branch}` : ""}`,
  );
  if ("error" in checked) {
    return { errors: { [fieldOf(checked.error)]: checked.error } };
  }
  return {
    spec: formatSkillSourceSpec(checked),
    id: customSkillSourceId(checked),
  };
}

const waiting = new Map<string, (r: SkillOpResultPayload) => void>();

/** Called for every `SKILLS_OP_RESULT`; true when a source dialog took it. */
export function resolveSourceResult(result: SkillOpResultPayload): boolean {
  const resolve = waiting.get(result.requestId);
  if (!resolve) return false;
  waiting.delete(result.requestId);
  resolve(result);
  return true;
}

function request(
  type:
    | typeof MessageType.SKILLS_ADD_SOURCE
    | typeof MessageType.SKILLS_REMOVE_SOURCE,
  payload: Record<string, string>,
): Promise<SkillOpResultPayload> {
  const requestId = nextRequestId();
  return new Promise((resolve) => {
    waiting.set(requestId, resolve);
    if (type === MessageType.SKILLS_ADD_SOURCE) {
      postTypedMessage(type, {
        requestId,
        spec: payload.spec,
        scope: payload.scope as SkillSourceScope,
      });
    } else {
      postTypedMessage(type, { requestId, sourceId: payload.sourceId });
    }
  });
}

export interface AddSourceOptions {
  sources: SkillSourceInfo[];
  hasWorkspace: boolean;
  /** The source was added; the library selects it. */
  onAdded: (sourceId: string | undefined) => void;
}

export function openAddSourceDialog(opts: AddSourceOptions): void {
  const existing = new Map(opts.sources.map((s) => [s.id, s.label]));
  const values = (v: Record<string, string>): SourceFormValues => ({
    repo: v.repo ?? "",
    path: v.path ?? "",
    branch: v.branch ?? "",
    host: v.host ?? "",
  });
  void DialogSystem.openForm({
    title: "Add skill source",
    size: "md",
    primary: "Add source",
    cancel: "Cancel",
    pendingLabel: "Checking the repository...",
    fields: [
      {
        name: "repo",
        label: "Repository",
        required: true,
        placeholder: "owner/repo or https://host/owner/repo",
        hint: "A GitHub or GitHub Enterprise repository. Pasting a URL fills the host.",
        autocomplete: "off",
      },
      {
        name: "path",
        label: "Skills folder",
        placeholder: DEFAULT_SKILLS_PATH,
        hint: "Folder holding one folder per skill, each with SKILL.md.",
        autocomplete: "off",
      },
      {
        name: "branch",
        label: "Branch",
        placeholder: "Default branch",
        autocomplete: "off",
      },
      {
        name: "host",
        label: "Host",
        placeholder: DEFAULT_SKILL_SOURCE_HOST,
        hint: "Change for GitHub Enterprise, e.g. ghe.example.com.",
        autocomplete: "off",
      },
      {
        name: "scope",
        label: "Save for",
        type: "select",
        required: true,
        value: opts.hasWorkspace ? "workspace" : "user",
        options: [
          {
            value: "workspace",
            label: "This workspace (shared in settings.json)",
          },
          { value: "user", label: "Just me (user settings)" },
        ],
      },
    ],
    validate: (v) => {
      if (!v.repo?.trim()) return null;
      const built = buildSourceSpec(values(v));
      if ("errors" in built) return built.errors;
      const dup = existing.get(built.id);
      return dup ? { repo: `This source is already listed as ${dup}.` } : null;
    },
    onSubmit: async (v) => {
      const built = buildSourceSpec(values(v));
      if ("errors" in built) throw new Error(Object.values(built.errors)[0]);
      const result = await request(MessageType.SKILLS_ADD_SOURCE, {
        spec: built.spec,
        scope: v.scope === "user" ? "user" : "workspace",
      });
      if (!result.ok) throw new Error(result.message);
      opts.onAdded(result.sourceId);
    },
  }).result;
}

const ORIGIN_TEXT: Record<string, string> = {
  workspace: "This workspace",
  user: "Just me",
};

export function openManageSourcesDialog(sources: SkillSourceInfo[]): void {
  const removable = sources.filter((s) => s.removable);
  const body = document.createElement("div");
  const note = document.createElement("p");
  note.className = "ui-dialog-message";
  note.textContent =
    "Removing a source keeps the skills you already installed from it.";
  const list = createList("Skill sources you added");
  for (const source of removable) {
    const item = createListRow({
      primary: source.label,
      secondary: `${ORIGIN_TEXT[source.origin] ?? source.origin} · ${source.host}`,
    });
    item.classList.add("ui-list-item-has-action");
    const button = createButton({
      label: "Remove",
      variant: "danger",
      iconStart: "trash",
      size: "sm",
      onClick: () => {
        button.disabled = true;
        void request(MessageType.SKILLS_REMOVE_SOURCE, {
          sourceId: source.id,
        }).then((r) => {
          if (r.ok) item.remove();
          else button.disabled = false;
        });
      },
    });
    item.appendChild(button);
    list.appendChild(item);
  }
  body.append(
    note,
    removable.length ? list : emptyNote("You haven't added any sources."),
  );
  void DialogSystem.openForm({
    title: "Manage sources",
    mode: "info",
    size: "md",
    primary: "Close",
    body,
  }).result;
}

function emptyNote(text: string): HTMLElement {
  const p = document.createElement("p");
  p.className = "ui-dialog-message";
  p.textContent = text;
  return p;
}
