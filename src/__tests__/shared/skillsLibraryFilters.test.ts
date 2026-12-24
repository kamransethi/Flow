import {
  DEFAULT_SAVED_SKILL_FILTERS,
  sanitizeSavedSkillFilters,
} from "../../shared/skillsLibraryFilters";

describe("sanitizeSavedSkillFilters", () => {
  it("returns defaults for garbage", () => {
    for (const raw of [undefined, null, 3, "x", [], true]) {
      expect(sanitizeSavedSkillFilters(raw)).toEqual(
        DEFAULT_SAVED_SKILL_FILTERS,
      );
    }
  });

  it("keeps valid values and drops bad fields individually", () => {
    expect(
      sanitizeSavedSkillFilters({
        source: "hub",
        lifecycle: 7,
        risk: "x".repeat(201),
        audience: "dev",
        installedOnly: "yes",
        category: "Security",
        query: "ignored",
      }),
    ).toEqual({
      ...DEFAULT_SAVED_SKILL_FILTERS,
      source: "hub",
      audience: "dev",
      category: "Security",
    });
  });

  it("keeps installedOnly only when true", () => {
    expect(
      sanitizeSavedSkillFilters({ installedOnly: true }).installedOnly,
    ).toBe(true);
  });
});
