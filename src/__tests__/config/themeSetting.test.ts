import {
  planThemeMigration,
  resolveEffectiveTheme,
} from "../../config/themeSetting";

describe("resolveEffectiveTheme", () => {
  it("defaults to light when neither key is set", () => {
    expect(resolveEffectiveTheme(undefined, undefined)).toBe("light");
    expect(resolveEffectiveTheme({}, {})).toBe("light");
  });

  it("uses theme when explicitly set, including the evening mode", () => {
    expect(
      resolveEffectiveTheme({ globalValue: "dark" }, { globalValue: "light" }),
    ).toBe("dark");
    expect(
      resolveEffectiveTheme(
        { globalValue: "evening" },
        { globalValue: "dark" },
      ),
    ).toBe("evening");
    expect(
      resolveEffectiveTheme({ workspaceFolderValue: "evening" }, undefined),
    ).toBe("evening");
  });

  it("never takes the evening mode from legacy themeOverride", () => {
    expect(resolveEffectiveTheme({}, { globalValue: "evening" })).toBe("light");
  });

  it("falls back to legacy themeOverride when theme is unset", () => {
    expect(resolveEffectiveTheme({}, { globalValue: "dark" })).toBe("dark");
  });

  it("prefers the most specific scope", () => {
    expect(
      resolveEffectiveTheme(
        { globalValue: "light", workspaceValue: "dark" },
        undefined,
      ),
    ).toBe("dark");
    expect(
      resolveEffectiveTheme(
        { workspaceValue: "light", workspaceFolderValue: "dark" },
        undefined,
      ),
    ).toBe("dark");
  });

  it("ignores invalid values such as system", () => {
    expect(resolveEffectiveTheme({ globalValue: "system" }, {})).toBe("light");
    expect(
      resolveEffectiveTheme({ globalValue: 3 }, { globalValue: "dark" }),
    ).toBe("dark");
  });
});

describe("planThemeMigration", () => {
  it("copies a global legacy value to global", () => {
    expect(planThemeMigration({}, { globalValue: "dark" })).toEqual([
      { target: "global", value: "dark" },
    ]);
  });

  it("copies at both scopes when both were set", () => {
    expect(
      planThemeMigration(undefined, {
        globalValue: "dark",
        workspaceValue: "light",
      }),
    ).toEqual([
      { target: "global", value: "dark" },
      { target: "workspace", value: "light" },
    ]);
  });

  it("does nothing when theme already has an explicit value", () => {
    expect(
      planThemeMigration({ globalValue: "light" }, { globalValue: "dark" }),
    ).toEqual([]);
    expect(
      planThemeMigration({ workspaceValue: "dark" }, { globalValue: "dark" }),
    ).toEqual([]);
  });

  it("does nothing when the legacy key is unset or invalid", () => {
    expect(planThemeMigration({}, undefined)).toEqual([]);
    expect(planThemeMigration({}, { globalValue: "system" })).toEqual([]);
  });

  it("is idempotent: after applying the plan, a second plan is empty", () => {
    const legacy = { globalValue: "dark" };
    const [step] = planThemeMigration({}, legacy);
    expect(planThemeMigration({ globalValue: step.value }, legacy)).toEqual([]);
  });
});
