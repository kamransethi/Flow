import { createActionRegistry } from "../../../features/home/homeRows";
import {
  buildSkillsModel,
  type SkillsModelInput,
  type SkillsSummary,
} from "../../../features/home/homeSkillsModel";
import type {
  InstalledSkill,
  SkillSourceInfo,
} from "../../../shared/skillsLibrary";
import {
  ADD_PRESENTATION_SKILL_COMMAND,
  ADD_SKILL_COMMAND,
  SKILLS_COMMANDS,
} from "../../../shared/skillCommands";

const build = (skills: SkillsModelInput["skills"]) => {
  const registry = createActionRegistry();
  return { model: buildSkillsModel({ skills }, registry), registry };
};

describe("buildSkillsModel", () => {
  it("wires the skill actions to the add-skill commands", () => {
    const { model, registry } = build({
      markdown: "outdated",
      presentation: "missing",
    });
    const [md, pres] = model.skills;
    expect(md).toMatchObject({
      id: "markdown",
      state: "outdated",
      action: { label: "Update" },
    });
    expect(pres).toMatchObject({
      id: "presentation",
      action: { label: "Add" },
    });
    expect(registry.get(md.action?.actionId as string)?.command).toBe(
      ADD_SKILL_COMMAND,
    );
    expect(registry.get(pres.action?.actionId as string)?.command).toBe(
      ADD_PRESENTATION_SKILL_COMMAND,
    );
  });

  it("offers no action for current or unavailable skills", () => {
    const { model } = build({ markdown: "current", presentation: "n/a" });
    expect(model.skills[0].action).toBeUndefined();
    expect(model.skills[1].action).toBeUndefined();
    expect(model.attention).toBe(false);
  });

  it("registers the library action", () => {
    const { model, registry } = build({
      markdown: "current",
      presentation: "current",
    });
    expect(registry.get(model.libraryActionId)?.command).toBe(
      "flow.skills.openLibrary",
    );
  });

  it("needs attention when a skill is missing or outdated", () => {
    expect(
      build({ markdown: "missing", presentation: "current" }).model.attention,
    ).toBe(true);
    expect(
      build({ markdown: "current", presentation: "outdated" }).model.attention,
    ).toBe(true);
  });
});

describe("buildSkillsModel: installed and sources", () => {
  const base = { markdown: "current", presentation: "current" } as const;
  const skill = (over: Partial<InstalledSkill>): InstalledSkill => ({
    id: "/x/a",
    name: "a",
    location: "workspace",
    folderLabel: ".opencode/skills",
    managedBy: "flow",
    skillId: "a",
    version: "1.0.0",
    updateAvailable: null,
    ...over,
  });
  const source = (over: Partial<SkillSourceInfo>): SkillSourceInfo => ({
    id: "s",
    label: "Src",
    status: "ok",
    count: 3,
    repoUrl: "https://github.com/o/r",
    host: "github.com",
    origin: "built-in",
    removable: false,
    ...over,
  });
  const run = (summary: SkillsSummary) => {
    const registry = createActionRegistry();
    return {
      model: buildSkillsModel({ skills: base, summary }, registry),
      registry,
    };
  };

  it("counts skills per location and lists unmanaged ones", () => {
    const { model, registry } = run({
      installed: [
        skill({ id: "1" }),
        skill({
          id: "2",
          location: "global",
          folderLabel: "~/.config/opencode/skills",
        }),
        skill({ id: "3", managedBy: "unknown" }),
      ],
      sources: [],
      fetchedAt: 1,
    });
    expect(model.installed.total).toBe(3);
    expect(model.installed.workspace).toMatchObject({
      count: 2,
      label: ".opencode/skills",
    });
    expect(model.installed.global).toMatchObject({
      count: 1,
      label: "~/.config/opencode/skills",
    });
    expect(model.installed.unmanaged).toBe(1);
    expect(model.installed.checking).toBe(false);
    expect(registry.get(model.installed.global.actionId)).toEqual({
      command: SKILLS_COMMANDS.openInstalled,
      args: ["global"],
    });
  });

  it("summarises updates, two names then 'and N more'", () => {
    const { model, registry } = run({
      installed: [
        skill({ id: "1", name: "a", updateAvailable: "2.0.0" }),
        skill({ id: "2", name: "b", updateAvailable: "1.1" }),
        skill({ id: "3", name: "c", updateAvailable: "3" }),
      ],
      sources: [],
      fetchedAt: 1,
    });
    expect(model.installed.updateCount).toBe(3);
    expect(model.installed.updateLine).toBe(
      "3 updates: a 2.0.0, b 1.1 and 1 more",
    );
    expect(registry.get(model.installed.updateAllActionId)?.command).toBe(
      SKILLS_COMMANDS.updateAll,
    );
  });

  it("says it is checking before the first fetch", () => {
    const { model } = run({ installed: [], sources: [], fetchedAt: null });
    expect(model.installed.checking).toBe(true);
    expect(model.installed.updateLine).toBeNull();
    expect(model.fetchedAt).toBeNull();
  });

  it("describes each source status with its action", () => {
    const { model, registry } = run({
      installed: [],
      fetchedAt: 5,
      sources: [
        source({ id: "ok", count: 42 }),
        source({ id: "na", status: "no-access" }),
        source({
          id: "so",
          status: "signed-out",
          host: "ghe.example.com",
          origin: "workspace",
          removable: true,
        }),
        source({ id: "nf", status: "not-found", removable: true }),
        source({ id: "em", status: "empty" }),
        source({ id: "er", status: "error", detail: "HTTP 500" }),
      ],
    });
    const [ok, na, so, nf, em, er] = model.sources;
    expect(ok).toMatchObject({
      description: "42 skills",
      tone: "ok",
      tooltip: "Built into Flow",
    });
    expect(na).toMatchObject({ description: "No access", tone: "warn" });
    expect(na.children?.[0]).toMatchObject({ label: "Request access" });
    expect(registry.get(na.children?.[0].actionId as string)).toEqual({
      command: SKILLS_COMMANDS.requestAccess,
      args: ["https://github.com/o/r"],
    });
    expect(so).toMatchObject({
      description: "Sign in to ghe.example.com",
      secondary: "ghe.example.com · workspace settings",
    });
    expect(registry.get(so.children?.[0].actionId as string)).toEqual({
      command: SKILLS_COMMANDS.signIn,
      args: ["ghe.example.com"],
    });
    const remove = so.children?.[1];
    expect(remove).toMatchObject({ label: "Remove", danger: true });
    expect(registry.get(remove?.actionId as string)).toEqual({
      command: SKILLS_COMMANDS.removeSource,
      args: ["so"],
    });
    expect(nf).toMatchObject({ description: "Not found", tone: "danger" });
    expect(em).toMatchObject({ description: "No skills found", tone: "warn" });
    expect(er).toMatchObject({
      description: "Couldn't load",
      tone: "danger",
      tooltip: "HTTP 500",
    });
    expect(ok.children).toBeUndefined();
  });
});
