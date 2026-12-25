import {
  EMPTY_FILTERS,
  NOT_SET,
  ageText,
  badgeFacts,
  cardAriaLabel,
  categoryCounts,
  defaultGlobalSelection,
  filterSkills,
  freshnessText,
  hasActiveFilters,
  installedSummaryText,
  invocationLabel,
  isOpenableUrl,
  lifecycleLabel,
  matchesQuery,
  riskLabel,
  sortProductionFirst,
  trustLine,
} from "../../../webview/skills-panel/skillsModel";
import { SKILL_CATEGORIES, UNCATEGORIZED } from "../../../shared/skillsLibrary";
import { makeSkill, makeSnapshot } from "./skillsFixtures";

describe("categoryCounts", () => {
  it("sorts by count, keeps zero rows and puts Uncategorized last", () => {
    const rows = categoryCounts([
      makeSkill({ name: "a", category: "IT & Security" }),
      makeSkill({ name: "b", category: "IT & Security" }),
      makeSkill({ name: "c", category: "Development" }),
      makeSkill({ name: "d", category: UNCATEGORIZED }),
      makeSkill({ name: "e", category: UNCATEGORIZED }),
      makeSkill({ name: "f", category: UNCATEGORIZED }),
    ]);
    expect(rows).toHaveLength(SKILL_CATEGORIES.length + 1);
    expect(rows[0]).toEqual({ category: "IT & Security", count: 2 });
    expect(rows[1]).toEqual({ category: "Development", count: 1 });
    expect(rows[2]).toEqual({ category: SKILL_CATEGORIES[0], count: 0 });
    expect(rows[rows.length - 1]).toEqual({
      category: UNCATEGORIZED,
      count: 3,
    });
  });
});

describe("filterSkills", () => {
  const skills = [
    makeSkill({ name: "tracker", tags: ["tickets"] }),
    makeSkill({
      name: "test-plan",
      description: "Generate test plans",
      lifecycle: null,
      risk: null,
    }),
    makeSkill({ name: "audit", sourceId: "other", risk: "high" }),
  ];

  it("searches name, description and tags, every word", () => {
    expect(matchesQuery(skills[0], "TICKETS")).toBe(true);
    expect(matchesQuery(skills[1], "test plans")).toBe(true);
    expect(matchesQuery(skills[1], "test kafka")).toBe(false);
  });

  it("applies source, lifecycle and risk filters including 'not set'", () => {
    const names = (f: Partial<typeof EMPTY_FILTERS>) =>
      filterSkills(skills, { ...EMPTY_FILTERS, ...f }, []).map((s) => s.name);
    expect(names({ source: "other" })).toEqual(["audit"]);
    expect(names({ lifecycle: NOT_SET })).toEqual(["test-plan"]);
    expect(names({ risk: "high" })).toEqual(["audit"]);
    expect(names({ query: "plans" })).toEqual(["test-plan"]);
  });

  it("keeps only installed skills when installedOnly is set", () => {
    const installed = [
      {
        id: "/w/.opencode/skills/tracker",
        name: "tracker",
        location: "workspace" as const,
        folderLabel: ".opencode/skills",
        managedBy: "flow" as const,
        skillId: "hub/tracker",
        version: "1.0.0",
        updateAvailable: null,
      },
    ];
    const result = filterSkills(
      skills,
      { ...EMPTY_FILTERS, installedOnly: true },
      installed,
    );
    expect(result.map((s) => s.name)).toEqual(["tracker"]);
    expect(hasActiveFilters({ ...EMPTY_FILTERS, installedOnly: true })).toBe(
      true,
    );
  });
});

describe("labels and copy", () => {
  it("sorts production first, then by name", () => {
    const sorted = sortProductionFirst([
      makeSkill({ name: "b", lifecycle: "experimental" }),
      makeSkill({ name: "z", lifecycle: "production" }),
      makeSkill({ name: "a", lifecycle: null }),
    ]);
    expect(sorted.map((s) => s.name)).toEqual(["z", "a", "b"]);
  });

  it("names missing metadata instead of hiding it", () => {
    expect(lifecycleLabel(null)).toBe("No lifecycle");
    expect(riskLabel(null)).toBe("Risk not set");
    expect(riskLabel("high")).toBe("High risk");
  });

  it("formats the cache age and freshness line", () => {
    expect(ageText(0, 30_000)).toBe("just now");
    expect(ageText(0, 4 * 60_000)).toBe("4 min ago");
    expect(ageText(0, 2 * 3_600_000)).toBe("2 h ago");
    const snapshot = makeSnapshot({
      skills: [makeSkill(), makeSkill({ name: "x" })],
      fetchedAt: 0,
    });
    expect(freshnessText(snapshot, 4 * 60_000)).toBe(
      "2 skills from 1 source · updated 4 min ago",
    );
  });

  it("writes the trust line in the library's words", () => {
    expect(
      trustLine(makeSkill({ trust: "reviewed", lifecycle: "experimental" })),
    ).toBe("Reviewed, not certified · experimental · owner example");
  });

  it("pre-ticks existing global folders", () => {
    expect(defaultGlobalSelection(makeSnapshot().globalTargets)).toEqual([
      "opencode",
    ]);
  });

  it("flags Needs harness only when the first workspace lacks it", () => {
    const skill = makeSkill({ needsHarness: true });
    const snap = makeSnapshot();
    expect(badgeFacts(skill, snap).needsHarness).toBe(false);
    snap.workspaceTargets[0].harnessPresent = false;
    expect(badgeFacts(skill, snap).needsHarness).toBe(true);
  });

  it("names always-on and CLI skills in the card's accessible name", () => {
    const skill = makeSkill({ alwaysOn: true, requiresCli: "some-cli" });
    const label = cardAriaLabel(skill, badgeFacts(skill, makeSnapshot()));
    expect(label).toContain("always on");
    expect(label).toContain("needs some-cli");
    const plain = makeSkill();
    expect(cardAriaLabel(plain, badgeFacts(plain, makeSnapshot()))).not.toMatch(
      /always on|needs some-cli/,
    );
  });

  it("describes how a skill is invoked", () => {
    expect(invocationLabel(makeSkill({ alwaysOn: true }))).toBe(
      "Always on, for every task",
    );
    expect(invocationLabel(makeSkill({ userInvokedOnly: true }))).toBe(
      "Only when you call it (/tracker)",
    );
    expect(invocationLabel(makeSkill())).toBe(
      "Agent decides from the description",
    );
  });

  it("opens only https links", () => {
    expect(isOpenableUrl("https://x.example")).toBe(true);
    expect(isOpenableUrl("javascript:alert(1)")).toBe(false);
    expect(isOpenableUrl("http://x.example")).toBe(false);
  });
});

describe("installedSummaryText", () => {
  const item = {
    id: "/w/.opencode/skills/tracker",
    name: "tracker",
    location: "workspace" as const,
    folderLabel: ".opencode/skills",
    managedBy: "flow" as const,
    skillId: "hub/tracker",
    version: "1.0.0",
    updateAvailable: null,
  };
  it("counts copies and pending updates", () => {
    expect(installedSummaryText([])).toBe("0 installed · 0 updates");
    expect(
      installedSummaryText([item, { ...item, updateAvailable: "1.1.0" }]),
    ).toBe("2 installed · 1 update");
  });
});
