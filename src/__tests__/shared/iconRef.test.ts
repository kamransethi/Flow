import {
  ICON_SHORTCODE_SOURCE,
  formatIconId,
  formatIconShortcode,
  parseIconId,
  parseIconShortcode,
  phosphorWeight,
} from "../../shared/iconRef";

describe("iconRef", () => {
  it.each([
    ["check", { set: "codicon", name: "check" }],
    ["x", { set: "codicon", name: "x" }],
    ["codicon:check", { set: "codicon", name: "check" }],
    ["ph:rocket-bold", { set: "ph", name: "rocket-bold" }],
    ["fa6-solid:0", { set: "fa6-solid", name: "0" }],
    ["fa6-brands:42-group", { set: "fa6-brands", name: "42-group" }],
  ])("parses id %s", (id, expected) => {
    expect(parseIconId(id)).toEqual(expected);
  });

  it.each([
    "",
    "Check",
    "nope:rocket",
    "ph:",
    ":check:",
    "ph:Rocket",
    "codicon:0",
  ])("rejects id %p", (id) => {
    expect(parseIconId(id)).toBeNull();
  });

  it("formats codicons bare and others qualified", () => {
    expect(formatIconId({ set: "codicon", name: "check" })).toBe("check");
    expect(formatIconId({ set: "ph", name: "rocket" })).toBe("ph:rocket");
  });

  it.each([
    [":check:", { set: "codicon", name: "check" }],
    [":x:", { set: "codicon", name: "x" }],
    [":icon[ph:rocket-bold]:", { set: "ph", name: "rocket-bold" }],
    [":icon[fa6-solid:house]:", { set: "fa6-solid", name: "house" }],
    [":icon[codicon:check]:", { set: "codicon", name: "check" }],
  ])("parses shortcode %s", (text, expected) => {
    expect(parseIconShortcode(text)).toEqual(expected);
  });

  it.each([
    ":icon[nope:x]:",
    "check",
    ":icon[ph:rocket]",
    " :check:",
    ":Check:",
  ])("rejects shortcode %p", (text) => {
    expect(parseIconShortcode(text)).toBeNull();
  });

  it("round-trips shortcodes", () => {
    for (const text of [
      ":check:",
      ":icon[ph:rocket-duotone]:",
      ":icon[fa6-brands:github]:",
    ]) {
      const parsed = parseIconShortcode(text);
      expect(parsed && formatIconShortcode(parsed)).toBe(text);
    }
  });

  it("exposes a scanner pattern for both forms", () => {
    const re = new RegExp(ICON_SHORTCODE_SOURCE, "g");
    const found = [..."a :check: b :icon[ph:rocket]: c".matchAll(re)].map(
      (m) => m[0],
    );
    expect(found).toEqual([":check:", ":icon[ph:rocket]:"]);
  });

  it("splits Phosphor weights", () => {
    expect(phosphorWeight("rocket")).toEqual({
      base: "rocket",
      weight: "regular",
    });
    expect(phosphorWeight("rocket-duotone")).toEqual({
      base: "rocket",
      weight: "duotone",
    });
    expect(phosphorWeight("circle-half-tilt-fill")).toEqual({
      base: "circle-half-tilt",
      weight: "fill",
    });
  });
});
