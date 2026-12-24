/**
 * Spec 141, AC 12 (S-06): when the Settings panel writes at User scope and a
 * Workspace value exists, the panel shows the overriding value; with no
 * override nothing extra shows.
 */
import {
  overrideScopeOf,
  overrideValueOf,
} from "../../config/settingOverrides";
import { formatOverrideValue } from "../../webview/chrome/settings/settingsOverrides";

describe("overrideValueOf", () => {
  it("returns the Workspace value that overrides User scope", () => {
    expect(overrideValueOf({ workspaceValue: "ollama" }, [])).toBe("ollama");
    expect(overrideScopeOf({ workspaceValue: "ollama" }, [])).toBe("workspace");
  });

  it("prefers a folder value over the Workspace value", () => {
    expect(
      overrideValueOf({ workspaceValue: "a" }, [
        undefined,
        { workspaceFolderValue: "b" },
      ]),
    ).toBe("b");
  });

  it("keeps a falsy override (false, 0, empty string)", () => {
    expect(overrideValueOf({ workspaceValue: false }, [])).toBe(false);
    expect(overrideValueOf({ workspaceValue: "" }, [])).toBe("");
  });

  it("returns nothing when only User or default apply", () => {
    expect(overrideValueOf({}, [])).toBeUndefined();
    expect(overrideValueOf(undefined, [{}])).toBeUndefined();
    expect(overrideScopeOf({}, [])).toBeUndefined();
  });
});

describe("formatOverrideValue", () => {
  it("shows strings as they are, other values as JSON, long ones shortened", () => {
    expect(formatOverrideValue("x")).toBe("x");
    expect(formatOverrideValue(false)).toBe("false");
    expect(formatOverrideValue(["a", 1])).toBe('["a",1]');
    expect(formatOverrideValue(undefined)).toBeUndefined();
    expect(formatOverrideValue("y".repeat(200))).toHaveLength(80);
  });
});
