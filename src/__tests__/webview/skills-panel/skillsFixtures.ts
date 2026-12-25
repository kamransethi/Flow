/** Fixture builders for the Skills Library panel tests (spec 157). */

import type {
  CatalogSkill,
  SkillsSnapshot,
} from "../../../shared/skillsLibrary";
import { DEFAULT_SAVED_SKILL_FILTERS } from "../../../shared/skillsLibraryFilters";

export function makeSkill(overrides: Partial<CatalogSkill> = {}): CatalogSkill {
  const name = overrides.name ?? "tracker";
  return {
    id: `hub/${name}`,
    sourceId: "hub",
    sourceLabel: "Best Skills",
    name,
    description: "Full-featured Tracker CLI.",
    category: "Development",
    rawCategory: "Development",
    lifecycle: "production",
    risk: "medium",
    audience: "technical",
    owner: "example",
    tags: [],
    version: "1.0.0",
    trust: "none",
    needsHarness: false,
    alwaysOn: false,
    userInvokedOnly: false,
    requiresCli: null,
    triggers: [],
    reviews: [],
    allowedTools: null,
    fileCount: 4,
    sizeBytes: 4096,
    folderUrl: `https://github.com/example/skills/tree/main/skills/${name}`,
    ...overrides,
  };
}

export function makeSnapshot(
  overrides: Partial<SkillsSnapshot> = {},
): SkillsSnapshot {
  return {
    status: "ready",
    message: null,
    refreshing: false,
    fetchedAt: 1_000_000,
    sources: [
      {
        id: "hub",
        label: "AI Hub",
        status: "ok",
        count: 3,
        repoUrl: "https://github.example/hub",
        host: "github.example",
        origin: "built-in",
        removable: false,
      },
    ],
    skills: [],
    installed: [],
    workspaceTargets: [
      {
        uri: "file:///work/notes",
        name: "notes",
        skillFolder: ".opencode/skills",
        harnessPresent: true,
      },
    ],
    globalTargets: [
      { id: "opencode", label: "~/.config/opencode/skills", exists: true },
    ],
    hubUrl: "https://hub.example",
    savedFilters: { ...DEFAULT_SAVED_SKILL_FILTERS },
    ...overrides,
  };
}
