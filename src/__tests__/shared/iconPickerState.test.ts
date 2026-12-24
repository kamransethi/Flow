/** @jest-environment node */
import {
  ICON_RECENTS_LIMIT,
  addIconRecent,
  isIconPickerContext,
  sanitizeIconPickerState,
  sanitizeIconPickerView,
  sanitizeIconPickerViews,
  sanitizeIconRecents,
  setIconPickerView,
} from "../../shared/iconPickerState";

describe("addIconRecent", () => {
  it("puts the new id first (most recently used)", () => {
    expect(addIconRecent(["check", "ph:rocket"], "fa6-solid:house")).toEqual([
      "fa6-solid:house",
      "check",
      "ph:rocket",
    ]);
  });

  it("moves an existing id to the front instead of duplicating it", () => {
    expect(addIconRecent(["check", "ph:rocket", "x"], "ph:rocket")).toEqual([
      "ph:rocket",
      "check",
      "x",
    ]);
  });

  it(`caps the list at ${ICON_RECENTS_LIMIT}`, () => {
    const many = Array.from({ length: ICON_RECENTS_LIMIT }, (_, i) => `i${i}`);
    const out = addIconRecent(many, "new");
    expect(out).toHaveLength(ICON_RECENTS_LIMIT);
    expect(out[0]).toBe("new");
    expect(out).not.toContain(`i${ICON_RECENTS_LIMIT - 1}`);
  });

  it("ignores ids parseIconId rejects", () => {
    const list = ["check"];
    expect(addIconRecent(list, "nope:thing")).toEqual(["check"]);
    expect(addIconRecent(list, "Bad Id")).toEqual(["check"]);
  });
});

describe("sanitizeIconRecents", () => {
  it("returns [] for non-arrays", () => {
    expect(sanitizeIconRecents(undefined)).toEqual([]);
    expect(sanitizeIconRecents("check")).toEqual([]);
    expect(sanitizeIconRecents({ ids: ["check"] })).toEqual([]);
  });

  it("drops non-strings, invalid ids and duplicates, keeping order", () => {
    expect(
      sanitizeIconRecents(["check", 3, "check", "zz:top", "ph:rocket", null]),
    ).toEqual(["check", "ph:rocket"]);
  });

  it("caps the stored list", () => {
    const many = Array.from({ length: 40 }, (_, i) => `i${i}`);
    expect(sanitizeIconRecents(many)).toHaveLength(ICON_RECENTS_LIMIT);
  });
});

describe("isIconPickerContext", () => {
  it("accepts the declared caller contexts only", () => {
    expect(isIconPickerContext("panels")).toBe(true);
    expect(isIconPickerContext("frontmatter")).toBe(true);
    expect(isIconPickerContext("quickPrompts")).toBe(true);
    expect(isIconPickerContext("default")).toBe(true);
    expect(isIconPickerContext("toc")).toBe(false);
    expect(isIconPickerContext(3)).toBe(false);
  });
});

describe("sanitizeIconPickerView", () => {
  it("keeps a known tab and Phosphor weight", () => {
    expect(sanitizeIconPickerView({ tab: "ph", weight: "duotone" })).toEqual({
      tab: "ph",
      weight: "duotone",
    });
  });

  it("drops extra fields", () => {
    expect(
      sanitizeIconPickerView({ tab: "all", weight: "bold", category: "x" }),
    ).toEqual({ tab: "all", weight: "bold" });
  });

  it("rejects unknown tabs, unknown weights and non-objects", () => {
    expect(sanitizeIconPickerView({ tab: "emoji", weight: "bold" })).toBeNull();
    expect(sanitizeIconPickerView({ tab: "ph", weight: "heavy" })).toBeNull();
    expect(sanitizeIconPickerView({ tab: "ph" })).toBeNull();
    expect(sanitizeIconPickerView("ph")).toBeNull();
    expect(sanitizeIconPickerView(null)).toBeNull();
    expect(sanitizeIconPickerView(["ph", "bold"])).toBeNull();
  });
});

describe("sanitizeIconPickerViews", () => {
  it("keeps valid entries and drops unknown contexts and invalid views", () => {
    expect(
      sanitizeIconPickerViews({
        panels: { tab: "ph", weight: "duotone" },
        quickPrompts: { tab: "codicon", weight: "regular" },
        toc: { tab: "ph", weight: "bold" },
        frontmatter: { tab: "nope", weight: "bold" },
        default: 7,
      }),
    ).toEqual({
      panels: { tab: "ph", weight: "duotone" },
      quickPrompts: { tab: "codicon", weight: "regular" },
    });
  });

  it("returns {} for non-objects", () => {
    expect(sanitizeIconPickerViews(undefined)).toEqual({});
    expect(sanitizeIconPickerViews("x")).toEqual({});
    expect(sanitizeIconPickerViews([{ tab: "ph", weight: "bold" }])).toEqual(
      {},
    );
  });
});

describe("setIconPickerView", () => {
  it("sets one context's view without touching the others", () => {
    const before = { panels: { tab: "ph" as const, weight: "bold" as const } };
    const out = setIconPickerView(before, "default", {
      tab: "fa6",
      weight: "thin",
    });
    expect(out).toEqual({
      panels: { tab: "ph", weight: "bold" },
      default: { tab: "fa6", weight: "thin" },
    });
    expect(before).toEqual({ panels: { tab: "ph", weight: "bold" } });
  });

  it("ignores an unknown context or invalid view", () => {
    const before = { panels: { tab: "ph" as const, weight: "bold" as const } };
    expect(
      setIconPickerView(before, "toc", { tab: "ph", weight: "bold" }),
    ).toEqual(before);
    expect(
      setIconPickerView(before, "panels", { tab: "ph", weight: "heavy" }),
    ).toEqual(before);
  });
});

describe("sanitizeIconPickerState", () => {
  it("sanitizes both halves of a picker-state payload", () => {
    expect(
      sanitizeIconPickerState({
        ids: ["check", "Bad Id", "ph:rocket"],
        views: { panels: { tab: "ph", weight: "fill" }, bogus: {} },
      }),
    ).toEqual({
      ids: ["check", "ph:rocket"],
      views: { panels: { tab: "ph", weight: "fill" } },
    });
  });

  it("returns an empty state for garbage", () => {
    expect(sanitizeIconPickerState(null)).toEqual({ ids: [], views: {} });
    expect(sanitizeIconPickerState("x")).toEqual({ ids: [], views: {} });
  });
});
