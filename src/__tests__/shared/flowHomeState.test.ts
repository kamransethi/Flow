import {
  sanitizeRecentNotes,
  touchRecent,
  sanitizeHomeSection,
  migrateLegacyTab,
  sanitizeGetStarted,
  sanitizeLinkScope,
  RECENT_NOTES_LIMIT,
} from "../../shared/flowHomeState";

describe("sanitizeLinkScope", () => {
  const folders = ["/ws/a", "/ws/b/"];
  it("keeps paths inside a workspace folder", () => {
    expect(sanitizeLinkScope("/ws/a", folders)).toBe("/ws/a");
    expect(sanitizeLinkScope("/ws/a/docs", folders)).toBe("/ws/a/docs");
    expect(sanitizeLinkScope("/ws/b/x", folders)).toBe("/ws/b/x");
  });
  it("drops paths outside, lookalikes and non-strings", () => {
    expect(sanitizeLinkScope("/elsewhere", folders)).toBeUndefined();
    expect(sanitizeLinkScope("/ws/abc", folders)).toBeUndefined();
    expect(sanitizeLinkScope(7, folders)).toBeUndefined();
    expect(sanitizeLinkScope("", folders)).toBeUndefined();
    expect(sanitizeLinkScope("/ws/a", [])).toBeUndefined();
  });
});

describe("sanitizeRecentNotes", () => {
  it("returns [] for non-arrays", () => {
    expect(sanitizeRecentNotes(undefined)).toEqual([]);
    expect(sanitizeRecentNotes("a.md")).toEqual([]);
    expect(sanitizeRecentNotes({})).toEqual([]);
  });
  it("drops non-strings, .., absolute paths and duplicates", () => {
    expect(
      sanitizeRecentNotes([
        "a.md",
        3,
        null,
        "../x.md",
        "a/../../x.md",
        "/etc/passwd",
        "C:\\x.md",
        "a.md",
        "b/c.md",
      ]),
    ).toEqual(["a.md", "b/c.md"]);
  });
  it("caps at 8", () => {
    const many = Array.from({ length: 12 }, (_, i) => `n${i}.md`);
    expect(sanitizeRecentNotes(many)).toHaveLength(RECENT_NOTES_LIMIT);
    expect(RECENT_NOTES_LIMIT).toBe(8);
  });
});

describe("touchRecent", () => {
  it("moves an existing entry to the front", () => {
    expect(touchRecent(["a.md", "b.md", "c.md"], "c.md")).toEqual([
      "c.md",
      "a.md",
      "b.md",
    ]);
  });
  it("caps at 8", () => {
    const list = Array.from({ length: 8 }, (_, i) => `n${i}.md`);
    const out = touchRecent(list, "new.md");
    expect(out).toHaveLength(8);
    expect(out[0]).toBe("new.md");
    expect(out).not.toContain("n7.md");
  });
  it("ignores invalid paths", () => {
    expect(touchRecent(["a.md"], "../x.md")).toEqual(["a.md"]);
  });
});

describe("one-column section state and legacy tab migration", () => {
  it("keeps known sections and defaults to share", () => {
    expect(sanitizeHomeSection("inbox")).toBe("inbox");
    expect(sanitizeHomeSection("attention")).toBe("inbox");
    expect(sanitizeHomeSection("get-started")).toBe("inbox");
    expect(sanitizeHomeSection("create")).toBe("docs");
    expect(sanitizeHomeSection("health")).toBe("inbox");
    expect(sanitizeHomeSection("note")).toBe("note");
    expect(sanitizeHomeSection("nope")).toBe("share");
    expect(sanitizeHomeSection(undefined)).toBe("share");
  });
  it("maps remembered tabs to sections and ignores junk", () => {
    expect(migrateLegacyTab("note")).toBe("note");
    expect(migrateLegacyTab("workspace")).toBe("share");
    expect(migrateLegacyTab("skills")).toBe("docs");
    expect(migrateLegacyTab("setup")).toBe("inbox");
    expect(migrateLegacyTab("nope")).toBeUndefined();
    expect(migrateLegacyTab(undefined)).toBeUndefined();
  });
});

describe("sanitizeGetStarted", () => {
  it("defaults on garbage", () => {
    const d = { dismissed: false, walkthroughOpened: false };
    expect(sanitizeGetStarted(undefined)).toEqual(d);
    expect(sanitizeGetStarted("x")).toEqual(d);
    expect(sanitizeGetStarted({ dismissed: "yes" })).toEqual(d);
  });
  it("keeps booleans", () => {
    expect(
      sanitizeGetStarted({ dismissed: true, walkthroughOpened: true }),
    ).toEqual({ dismissed: true, walkthroughOpened: true });
  });
});
