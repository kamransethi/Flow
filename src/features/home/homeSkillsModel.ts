/**
 * homeSkillsModel.ts: the "Skills" tab of Flow Home (spec 162): the bundled
 * Flow skills, the installed-skills summary, the skill sources and the link
 * to the skills library. Pure.
 */

import type {
  InstalledSkill,
  SkillSourceInfo,
} from "../../shared/skillsLibrary";
import type {
  HomeRow,
  HomeSkillsLocation,
  HomeSkillsModel,
  HomeTone,
} from "../../shared/payloads/homePayloads";
import {
  ADD_PRESENTATION_SKILL_COMMAND,
  ADD_SKILL_COMMAND,
  SKILLS_COMMANDS,
} from "../../shared/skillCommands";
import { STATUS_COMMANDS } from "../flowStatusModel";
import { registerCommand, toHomeAction, type ActionRegistry } from "./homeRows";
import type { SkillState } from "./homeSetupModel";

/** What the skills library knows, read from its cache (never fetched by Home). */
export interface SkillsSummary {
  installed: InstalledSkill[];
  sources: SkillSourceInfo[];
  /** Null until the catalog was fetched once. */
  fetchedAt: number | null;
  /** Restricted Mode is hiding sources the workspace defines. */
  restricted?: boolean;
}

export interface SkillsModelInput {
  skills: { markdown: SkillState; presentation: SkillState };
  /** Absent in tests that only cover the Flow skills section. */
  summary?: SkillsSummary;
}

const SKILL_ACTIONS = {
  markdown: { command: ADD_SKILL_COMMAND, noun: "Markdown skill" },
  presentation: {
    command: ADD_PRESENTATION_SKILL_COMMAND,
    noun: "Presentation skill",
  },
} as const;

const EMPTY_SUMMARY: SkillsSummary = {
  installed: [],
  sources: [],
  fetchedAt: null,
};

const ORIGIN_LABEL: Record<SkillSourceInfo["origin"], string> = {
  "built-in": "",
  workspace: "workspace settings",
  user: "user settings",
};
const DEFAULT_HOST = "github.com";

function skillRows(
  input: SkillsModelInput,
  registry: ActionRegistry,
): HomeSkillsModel["skills"] {
  return (["markdown", "presentation"] as const).map((id) => {
    const state = input.skills[id];
    const { command, noun } = SKILL_ACTIONS[id];
    const row: HomeSkillsModel["skills"][number] = { id, label: noun, state };
    if (state === "missing" || state === "outdated") {
      row.action = toHomeAction(
        registry,
        `skill:${id}`,
        state === "missing" ? "Add" : "Update",
        command,
      );
    }
    return row;
  });
}

function locationRow(
  installed: InstalledSkill[],
  location: InstalledSkill["location"],
  registry: ActionRegistry,
): HomeSkillsLocation {
  const inLocation = installed.filter((s) => s.location === location);
  return {
    count: inLocation.length,
    label: inLocation[0]?.folderLabel ?? "",
    actionId: registerCommand(
      registry,
      `skills:installed:${location}`,
      SKILLS_COMMANDS.openInstalled,
      location,
    ),
  };
}

/** "2 updates: a 1.0, b 2.0"; the first two names, then "and N more". */
function updateLine(updates: InstalledSkill[]): string | null {
  if (!updates.length) return null;
  const named = updates
    .slice(0, 2)
    .map((s) => `${s.name} ${s.updateAvailable ?? ""}`.trim());
  const more = updates.length - named.length;
  const noun = updates.length === 1 ? "update" : "updates";
  return `${updates.length} ${noun}: ${named.join(", ")}${
    more > 0 ? ` and ${more} more` : ""
  }`;
}

function installedModel(
  summary: SkillsSummary,
  registry: ActionRegistry,
): HomeSkillsModel["installed"] {
  const { installed } = summary;
  const updates = installed.filter(
    (s) => s.managedBy === "flow" && s.updateAvailable,
  );
  return {
    total: installed.length,
    workspace: locationRow(installed, "workspace", registry),
    global: locationRow(installed, "global", registry),
    updateLine: updateLine(updates),
    updateCount: updates.length,
    updateActionId: registerCommand(
      registry,
      "skills:installed:updates",
      SKILLS_COMMANDS.openInstalled,
      "updates",
    ),
    checking: summary.fetchedAt === null,
    unmanaged: installed.filter(
      (s) => s.managedBy !== "flow" && s.managedBy !== "flow-builtin",
    ).length,
    updateAllActionId: registerCommand(
      registry,
      "skills:updateAll",
      SKILLS_COMMANDS.updateAll,
    ),
  };
}

function stateOf(source: SkillSourceInfo): { text: string; tone: HomeTone } {
  switch (source.status) {
    case "ok":
      return {
        text: `${source.count} ${source.count === 1 ? "skill" : "skills"}`,
        tone: "ok",
      };
    case "no-access":
      return { text: "No access", tone: "warn" };
    case "signed-out":
      return { text: `Sign in to ${source.host}`, tone: "warn" };
    case "not-found":
      return { text: "Not found", tone: "danger" };
    case "empty":
      return { text: "No skills found", tone: "warn" };
    case "error":
      return { text: "Couldn't load", tone: "danger" };
  }
}

function tooltipOf(source: SkillSourceInfo): string | undefined {
  if (source.status === "error" && source.detail) return source.detail;
  if (source.origin === "built-in") return "Built into Flow";
  return undefined;
}

/** Host and origin, only for non-default hosts and custom sources. */
function secondaryOf(source: SkillSourceInfo): string {
  const customHost = source.host !== DEFAULT_HOST;
  const custom = source.origin === "workspace" || source.origin === "user";
  if (!customHost && !custom) return "";
  return [customHost ? source.host : "", ORIGIN_LABEL[source.origin]]
    .filter(Boolean)
    .join(" · ");
}

function sourceActions(
  source: SkillSourceInfo,
  registry: ActionRegistry,
): HomeRow[] {
  const rows: HomeRow[] = [];
  const add = (
    key: string,
    label: string,
    command: string,
    arg: string,
    danger = false,
  ): void => {
    const id = `skills:source:${source.id}:${key}`;
    rows.push({
      id,
      label,
      actionId: registerCommand(registry, id, command, arg),
      ...(danger ? { danger } : {}),
    });
  };
  if (source.status === "no-access")
    add(
      "request",
      "Request access",
      SKILLS_COMMANDS.requestAccess,
      source.repoUrl,
    );
  if (source.status === "signed-out")
    add("signIn", "Sign in", SKILLS_COMMANDS.signIn, source.host);
  if (source.removable)
    add("remove", "Remove", SKILLS_COMMANDS.removeSource, source.id, true);
  return rows;
}

function sourceRow(source: SkillSourceInfo, registry: ActionRegistry): HomeRow {
  const { text, tone } = stateOf(source);
  const secondary = secondaryOf(source);
  const tooltip = tooltipOf(source);
  const children = sourceActions(source, registry);
  return {
    id: `skills:source:${source.id}`,
    label: source.label,
    description: text,
    tone,
    ...(secondary ? { secondary } : {}),
    ...(tooltip ? { tooltip } : {}),
    ...(children.length ? { children } : {}),
  };
}

export function buildSkillsModel(
  input: SkillsModelInput,
  registry: ActionRegistry,
): HomeSkillsModel {
  const skills = skillRows(input, registry);
  const summary = input.summary ?? EMPTY_SUMMARY;
  return {
    skills,
    libraryActionId: registerCommand(
      registry,
      "skillsLibrary",
      STATUS_COMMANDS.openSkillsLibrary,
    ),
    installed: installedModel(summary, registry),
    sources: summary.sources.map((s) => sourceRow(s, registry)),
    addSourceActionId: registerCommand(
      registry,
      "skills:addSource",
      SKILLS_COMMANDS.addSource,
    ),
    refreshActionId: registerCommand(
      registry,
      "skills:refresh",
      SKILLS_COMMANDS.refresh,
    ),
    fetchedAt: summary.fetchedAt,
    restricted: summary.restricted === true,
    attention: skills.some(
      (s) => s.state === "missing" || s.state === "outdated",
    ),
  };
}
