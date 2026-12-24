import {
  SKILL_CATEGORIES,
  UNCATEGORIZED,
  compareVersions,
  isSafeSkillName,
  normalizeCategory,
  trustTier,
} from "../../shared/skillsLibrary";

describe("normalizeCategory", () => {
  it("keeps the skill categories as they are", () => {
    for (const category of SKILL_CATEGORIES) {
      expect(normalizeCategory(category)).toBe(category);
    }
  });

  it("maps best-skills slugs and legacy labels onto display labels", () => {
    expect(normalizeCategory("design-media")).toBe("Design & Media");
    expect(normalizeCategory("dev-programming")).toBe("Development");
    expect(normalizeCategory("Deployment / DevOps")).toBe("IT & Security");
    expect(normalizeCategory("  developer tools ")).toBe("Development");
  });

  it("puts missing and unknown categories under Uncategorized", () => {
    expect(normalizeCategory("")).toBe(UNCATEGORIZED);
    expect(normalizeCategory("Nonsense")).toBe(UNCATEGORIZED);
    expect(normalizeCategory(42)).toBe(UNCATEGORIZED);
  });

  it("uses the source default when the skill has no category", () => {
    expect(normalizeCategory(undefined, "IT & Security")).toBe("IT & Security");
    expect(normalizeCategory("Testing", "IT & Security")).toBe("Development");
  });
});

describe("trustTier", () => {
  it("uses reviewed/certified tags and production lifecycle", () => {
    expect(trustTier(["certified", "qa"], "production")).toBe("certified");
    expect(trustTier(["reviewed"], "experimental")).toBe("reviewed");
    expect(trustTier(["qa"], "production")).toBe("reviewed");
    expect(trustTier([], null)).toBe("none");
  });
});

describe("isSafeSkillName", () => {
  it("accepts folder names and refuses path escapes", () => {
    expect(isSafeSkillName("generate-test-plan")).toBe(true);
    expect(isSafeSkillName("a_b.c")).toBe(true);
    expect(isSafeSkillName("..")).toBe(false);
    expect(isSafeSkillName("../x")).toBe(false);
    expect(isSafeSkillName("a/b")).toBe(false);
    expect(isSafeSkillName("a\\b")).toBe(false);
    expect(isSafeSkillName("")).toBe(false);
    expect(isSafeSkillName(".hidden")).toBe(false);
  });
});

describe("compareVersions", () => {
  it("orders dotted versions numerically", () => {
    expect(compareVersions("1.10.0", "1.9.0")).toBeGreaterThan(0);
    expect(compareVersions("v1.2.0", "1.2.0")).toBe(0);
    expect(compareVersions("1.2", "1.2.1")).toBeLessThan(0);
  });
});
