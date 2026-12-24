import {
  SETTINGS_PAGE_IDS,
  normalizeSettingsAnchor,
  normalizeSettingsPageId,
  normalizeSettingsTarget,
  parseSettingsTargetFromSearch,
} from "../../shared/settingsPages";
import { pages } from "../../webview/settings/settingsPageDefs";

describe("settings page ids", () => {
  it("match the pages the panel renders, in order", () => {
    expect(pages.map((p) => p.id)).toEqual([...SETTINGS_PAGE_IDS]);
  });

  it("normalises known ids, trimming whitespace", () => {
    expect(normalizeSettingsPageId(" ai ")).toBe("ai");
    expect(normalizeSettingsPageId("quick-prompts")).toBe("quick-prompts");
  });

  it.each([
    ["quickPrompts", "quick-prompts"],
    ["quick_prompts", "quick-prompts"],
    ["index", "indexer"],
    ["graph", "indexer"],
  ])("maps the alias %s to %s", (alias, id) => {
    expect(normalizeSettingsPageId(alias)).toBe(id);
  });

  it.each([undefined, null, 4, "", "nope", {}])("rejects %p", (value) => {
    expect(normalizeSettingsPageId(value)).toBeUndefined();
  });
});

describe("settings anchors", () => {
  it("strips the extension prefix", () => {
    expect(normalizeSettingsAnchor("flow.indexer.enabled")).toBe(
      "indexer.enabled",
    );
  });

  it("rejects empty, non-string and over-long values", () => {
    expect(normalizeSettingsAnchor("  ")).toBeUndefined();
    expect(normalizeSettingsAnchor(3)).toBeUndefined();
    expect(normalizeSettingsAnchor("x".repeat(201))).toBeUndefined();
  });
});

describe("normalizeSettingsTarget", () => {
  it("accepts a bare page id", () => {
    expect(normalizeSettingsTarget("doctor")).toEqual({ page: "doctor" });
    expect(normalizeSettingsTarget("bogus")).toEqual({});
  });

  it("keeps only the valid parts of an object", () => {
    expect(normalizeSettingsTarget({ page: "ai", anchor: "aiModel" })).toEqual({
      page: "ai",
      anchor: "aiModel",
    });
    expect(
      normalizeSettingsTarget({ page: "bogus", anchor: "aiModel" }),
    ).toEqual({ anchor: "aiModel" });
  });

  it("returns an empty target for anything else", () => {
    expect(normalizeSettingsTarget(undefined)).toEqual({});
    expect(normalizeSettingsTarget(42)).toEqual({});
    expect(normalizeSettingsTarget(null)).toEqual({});
  });
});

describe("parseSettingsTargetFromSearch", () => {
  it("reads page and anchor from the query string", () => {
    expect(
      parseSettingsTargetFromSearch("?page=export&anchor=chromePath"),
    ).toEqual({ page: "export", anchor: "chromePath" });
  });

  it("ignores an unknown page and an empty query", () => {
    expect(parseSettingsTargetFromSearch("?page=zzz")).toEqual({});
    expect(parseSettingsTargetFromSearch("")).toEqual({});
  });
});
