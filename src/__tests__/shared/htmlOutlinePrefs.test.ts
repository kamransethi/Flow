import {
  HTML_OUTLINE_PREF_DEFAULTS,
  isHtmlOutlinePrefKey,
  sanitizeHtmlOutlinePrefs,
} from "../../shared/htmlOutlinePrefs";

describe("htmlOutlinePrefs", () => {
  it("falls back to the defaults for garbage", () => {
    expect(sanitizeHtmlOutlinePrefs(undefined)).toEqual(
      HTML_OUTLINE_PREF_DEFAULTS,
    );
    expect(sanitizeHtmlOutlinePrefs("x")).toEqual(HTML_OUTLINE_PREF_DEFAULTS);
    expect(
      sanitizeHtmlOutlinePrefs({ editOnSlide: "no", showOutline: true }),
    ).toEqual({ ...HTML_OUTLINE_PREF_DEFAULTS, showOutline: true });
  });
  it("accepts only known keys", () => {
    expect(isHtmlOutlinePrefKey("showOutline")).toBe(true);
    expect(isHtmlOutlinePrefKey("toString")).toBe(false);
    expect(isHtmlOutlinePrefKey(3)).toBe(false);
  });
});
