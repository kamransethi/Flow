/** @jest-environment node */
/**
 * Spec 121 FR-001..FR-005 — pure picker model: tabs, Phosphor weight view,
 * search ranking + grouping, row layout, virtualization window, keyboard
 * movement.
 */
import {
  buildSections,
  buildTabs,
  categoriesForTab,
  iconsForView,
  layoutRows,
  moveIndex,
  rankIcon,
  resolveInitialView,
  rowOfIndex,
  visibleRange,
  type IconSection,
  type PickerIcon,
} from "../../../webview/utils/iconPickerModel";
import { FIXTURE_INDEX } from "../../helpers/iconFixtures";
import type { IconSetId } from "../../../shared/iconRef";

const ALL_SETS = ["codicon", "ph", "fa6-solid"] as const;

function ids(section: IconSection): string[] {
  return section.icons.map((i) => i.id);
}

describe("buildTabs", () => {
  it("offers All plus one tab per set family, Font Awesome grouped", () => {
    const tabs = buildTabs(["codicon", "ph", "fa6-solid", "fa6-brands"]);
    expect(tabs.map((t) => t.label)).toEqual([
      "All",
      "Phosphor",
      "Font Awesome",
      "Codicons",
    ]);
    expect(tabs[2].sets).toEqual(["fa6-solid", "fa6-brands"]);
  });

  it("orders tabs Phosphor, Font Awesome, Codicons whatever the caller order", () => {
    const orders: IconSetId[][] = [
      ["codicon", "fa6-brands", "ph", "fa6-solid", "fa6-regular"],
      ["fa6-regular", "codicon", "fa6-solid", "fa6-brands", "ph"],
      ["ph", "fa6-solid", "fa6-regular", "fa6-brands", "codicon"],
    ];
    for (const sets of orders) {
      const tabs = buildTabs(sets);
      expect(tabs.map((t) => t.id)).toEqual(["all", "ph", "fa6", "codicon"]);
      expect(tabs[0].sets).toEqual([
        "ph",
        "fa6-solid",
        "fa6-regular",
        "fa6-brands",
        "codicon",
      ]);
      expect(tabs[2].sets).toEqual(["fa6-solid", "fa6-regular", "fa6-brands"]);
    }
  });

  it("de-duplicates repeated sets", () => {
    const tabs = buildTabs(["codicon", "ph", "codicon"]);
    expect(tabs.map((t) => t.id)).toEqual(["all", "ph", "codicon"]);
    expect(tabs[0].sets).toEqual(["ph", "codicon"]);
  });

  it("codicon-only callers get just All + Codicons", () => {
    expect(buildTabs(["codicon"]).map((t) => t.id)).toEqual(["all", "codicon"]);
  });
});

describe("categoriesForTab", () => {
  it("lists the categories of the tab's sets; none for All", () => {
    const tabs = buildTabs(ALL_SETS);
    expect(categoriesForTab(FIXTURE_INDEX, tabs[0])).toEqual([]);
    const codicons = tabs.find((t) => t.id === "codicon")!;
    expect(categoriesForTab(FIXTURE_INDEX, codicons)).toEqual([
      "debug",
      "general",
    ]);
  });
});

describe("iconsForView (Phosphor weight)", () => {
  it("shows one weight at a time; regular uses the bare name", () => {
    const regular = iconsForView(FIXTURE_INDEX, ["ph"], "regular").map(
      (i) => i.id,
    );
    expect(regular).toEqual(["ph:currency-dollar", "ph:rocket"]);
    const bold = iconsForView(FIXTURE_INDEX, ["ph"], "bold").map((i) => i.id);
    expect(bold).toEqual([
      "ph:currency-dollar-bold",
      "ph:rocket-bold",
      "ph:bolt-bold",
    ]);
  });

  it("only includes the requested sets (codicon callers never see SVG sets)", () => {
    const icons = iconsForView(FIXTURE_INDEX, ["codicon"], "regular");
    expect(icons.every((i) => i.set === "codicon")).toBe(true);
    expect(icons.map((i) => i.id)).toContain("x");
  });
});

describe("rankIcon", () => {
  const icon = (name: string, tags = ""): PickerIcon => ({
    id: name,
    set: "codicon",
    name,
    tags,
    category: "",
  });

  it("ranks exact < prefix < contains < tag, -1 for no match", () => {
    expect(rankIcon(icon("rocket"), "rocket")).toBe(0);
    expect(rankIcon(icon("rocket-launch"), "rocket")).toBe(1);
    expect(rankIcon(icon("big-rocket"), "rocket")).toBe(2);
    expect(rankIcon(icon("ship", "rocket boat"), "rocket")).toBe(3);
    expect(rankIcon(icon("ship"), "rocket")).toBe(-1);
  });

  it("treats spaces in the query as name hyphens and matches multi-word tags", () => {
    expect(rankIcon(icon("arrow-left"), "arrow left")).toBe(0);
    expect(rankIcon(icon("cash", "money finance bank"), "finance money")).toBe(
      3,
    );
  });
});

describe("buildSections", () => {
  const base = {
    index: FIXTURE_INDEX,
    sets: ALL_SETS,
    category: "",
    weight: "regular" as const,
    recents: [] as string[],
  };

  it("groups the browse view by set in display order (Phosphor, Font Awesome, Codicons)", () => {
    const sections = buildSections({ ...base, query: "" });
    expect(sections.map((s) => s.set)).toEqual(["ph", "fa6-solid", "codicon"]);
    expect(sections.map((s) => s.label)).toEqual([
      "Phosphor",
      "Font Awesome Solid",
      "Codicons",
    ]);
  });

  it("section order is independent of the caller's set order, browsing and searching", () => {
    const orders: IconSetId[][] = [
      ["codicon", "fa6-solid", "ph"],
      ["fa6-solid", "codicon", "ph"],
      ["ph", "fa6-solid", "codicon"],
    ];
    for (const sets of orders) {
      expect(
        buildSections({ ...base, sets, query: "" }).map((s) => s.set),
      ).toEqual(["ph", "fa6-solid", "codicon"]);
      expect(
        buildSections({ ...base, sets, query: "rocket" }).map((s) => s.set),
      ).toEqual(["ph", "fa6-solid", "codicon"]);
    }
  });

  it("keeps the Recent section first, ahead of the ordered set sections", () => {
    const sections = buildSections({
      ...base,
      sets: ["codicon", "ph"],
      query: "",
      recents: ["check"],
    });
    expect(sections.map((s) => s.key)).toEqual(["recent", "ph", "codicon"]);
  });

  it("SC-003: 'launch' finds codicon rocket; 'money' finds a Phosphor currency icon", () => {
    const launch = buildSections({ ...base, query: "launch" });
    expect(ids(launch.find((s) => s.set === "codicon")!)).toContain("rocket");
    const money = buildSections({ ...base, query: "money" });
    expect(money.map((s) => s.set)).toEqual(["ph"]);
    expect(ids(money[0])).toEqual(["ph:currency-dollar"]);
  });

  it("orders results exact > prefix > contains > tag within a set", () => {
    const sections = buildSections({
      ...base,
      sets: ["codicon"],
      query: "debug",
    });
    expect(ids(sections[0])).toEqual(["debug", "debug-alt"]);
    const rocket = buildSections({
      ...base,
      sets: ["codicon"],
      query: "rocket",
    });
    expect(ids(rocket[0])).toEqual(["rocket", "rocket-launch-x"]);
    const launch = buildSections({
      ...base,
      sets: ["codicon"],
      query: "launch",
    });
    // "rocket-launch-x" contains the name; "rocket" only matches by tag.
    expect(ids(launch[0])).toEqual(["rocket-launch-x", "rocket"]);
  });

  it("drops sets with no matches", () => {
    const sections = buildSections({ ...base, query: "house" });
    expect(sections.map((s) => s.set)).toEqual(["fa6-solid"]);
  });

  it("filters by category", () => {
    const sections = buildSections({
      ...base,
      sets: ["codicon"],
      query: "",
      category: "debug",
    });
    expect(ids(sections[0])).toEqual(["debug", "debug-alt"]);
  });

  it("prepends a Recent section (enabled sets only) when the search is empty", () => {
    const recents = ["ph:rocket-bold", "check", "fa6-brands:github", "junk id"];
    const browse = buildSections({
      ...base,
      sets: ["codicon", "ph"],
      query: "",
      recents,
    });
    expect(browse[0].key).toBe("recent");
    expect(ids(browse[0])).toEqual(["ph:rocket-bold", "check"]);
    const searching = buildSections({ ...base, query: "rocket", recents });
    expect(searching.some((s) => s.key === "recent")).toBe(false);
  });
});

/** A Codicons section followed by a Phosphor one (layout tests only). */
function codiconThenPhosphor(): IconSection[] {
  const q = {
    index: FIXTURE_INDEX,
    query: "",
    category: "",
    weight: "regular" as const,
    recents: [] as string[],
  };
  return [
    ...buildSections({ ...q, sets: ["codicon"] }),
    ...buildSections({ ...q, sets: ["ph"] }),
  ];
}

describe("layoutRows", () => {
  const sections = codiconThenPhosphor();

  it("emits a header row then chunks icons into rows of `columns`", () => {
    const { rows, icons } = layoutRows(sections, 4, () => "ok");
    expect(rows.map((r) => r.kind)).toEqual([
      "header",
      "icons",
      "icons",
      "header",
      "icons",
    ]);
    expect(icons).toHaveLength(8);
    const second = rows[2];
    expect(second.kind === "icons" && second.start).toBe(4);
  });

  it("FR-010: replaces a failed set's icons with a status row", () => {
    const { rows, icons } = layoutRows(sections, 4, (set) =>
      set === "ph" ? "error" : "ok",
    );
    expect(rows.map((r) => r.kind)).toEqual([
      "header",
      "icons",
      "icons",
      "header",
      "status",
    ]);
    expect(icons.every((i) => i.set === "codicon")).toBe(true);
  });

  it("emits a single empty row when there is nothing to show", () => {
    expect(layoutRows([], 9, () => "ok").rows).toEqual([{ kind: "empty" }]);
  });
});

describe("visibleRange", () => {
  it("covers the viewport plus overscan, clamped to the row count", () => {
    expect(visibleRange(0, 100, 20, 1000, 2)).toEqual({ start: 0, end: 7 });
    expect(visibleRange(400, 100, 20, 1000, 2)).toEqual({ start: 18, end: 27 });
    expect(visibleRange(19950, 100, 20, 1000, 2)).toEqual({
      start: 995,
      end: 1000,
    });
  });

  it("handles an empty list and a zero-height viewport", () => {
    expect(visibleRange(0, 100, 20, 0, 2)).toEqual({ start: 0, end: 0 });
    expect(visibleRange(0, 0, 20, 10, 2)).toEqual({ start: 0, end: 3 });
  });
});

describe("moveIndex (keyboard grid navigation)", () => {
  // codicon: 6 icons → rows of 4: [0..3], [4,5]; ph: 2 icons → [6,7]
  const sections = codiconThenPhosphor();
  const { rows, icons } = layoutRows(sections, 4, () => "ok");
  const n = icons.length;

  it("Left/Right step through the flat order, clamped at the ends", () => {
    expect(moveIndex(rows, n, 0, "ArrowRight", 3)).toBe(1);
    expect(moveIndex(rows, n, 3, "ArrowRight", 3)).toBe(4);
    expect(moveIndex(rows, n, 0, "ArrowLeft", 3)).toBe(0);
    expect(moveIndex(rows, n, n - 1, "ArrowRight", 3)).toBe(n - 1);
  });

  it("Up/Down keep the column, clamping into shorter rows, crossing sections", () => {
    expect(moveIndex(rows, n, 1, "ArrowDown", 3)).toBe(5);
    expect(moveIndex(rows, n, 3, "ArrowDown", 3)).toBe(5); // short row
    expect(moveIndex(rows, n, 5, "ArrowDown", 3)).toBe(7); // into ph section
    expect(moveIndex(rows, n, 7, "ArrowUp", 3)).toBe(5);
    expect(moveIndex(rows, n, 2, "ArrowUp", 3)).toBe(2); // first row stays
  });

  it("Home/End jump to the first/last icon", () => {
    expect(moveIndex(rows, n, 5, "Home", 3)).toBe(0);
    expect(moveIndex(rows, n, 0, "End", 3)).toBe(n - 1);
  });

  it("PageDown/PageUp move by a page of icon rows", () => {
    expect(moveIndex(rows, n, 0, "PageDown", 2)).toBe(6);
    expect(moveIndex(rows, n, 6, "PageUp", 2)).toBe(0);
    expect(moveIndex(rows, n, 1, "PageDown", 10)).toBe(7);
  });

  it("starts at 0 when nothing is focused yet", () => {
    expect(moveIndex(rows, n, -1, "ArrowDown", 3)).toBe(0);
  });

  it("rowOfIndex finds the row holding an icon", () => {
    expect(rowOfIndex(rows, 0)).toBe(1);
    expect(rowOfIndex(rows, 7)).toBe(4);
    expect(rowOfIndex(rows, 99)).toBe(-1);
  });
});

describe("resolveInitialView (remembered view per caller)", () => {
  const multi = buildTabs(["codicon", "ph", "fa6-solid"]);

  it("defaults to All + regular with no current and nothing remembered", () => {
    expect(resolveInitialView(multi, null, null)).toEqual({
      tab: "all",
      weight: "regular",
    });
  });

  it("restores the remembered tab and weight", () => {
    expect(
      resolveInitialView(multi, null, { tab: "ph", weight: "duotone" }),
    ).toEqual({ tab: "ph", weight: "duotone" });
  });

  it("current icon wins: opens on its family tab", () => {
    const remembered = { tab: "ph" as const, weight: "duotone" as const };
    expect(resolveInitialView(multi, "check", remembered)).toEqual({
      tab: "codicon",
      weight: "duotone",
    });
    expect(resolveInitialView(multi, "fa6-solid:house", remembered)).toEqual({
      tab: "fa6",
      weight: "duotone",
    });
  });

  it("a Phosphor current also sets its weight", () => {
    expect(
      resolveInitialView(multi, "ph:rocket-bold", {
        tab: "codicon",
        weight: "duotone",
      }),
    ).toEqual({ tab: "ph", weight: "bold" });
    expect(resolveInitialView(multi, "ph:rocket", null)).toEqual({
      tab: "ph",
      weight: "regular",
    });
  });

  it("a current icon from a set not offered (or unparseable) falls back to the remembered view", () => {
    const tabs = buildTabs(["codicon", "ph"]);
    const remembered = { tab: "ph" as const, weight: "fill" as const };
    expect(resolveInitialView(tabs, "fa6-solid:house", remembered)).toEqual(
      remembered,
    );
    expect(resolveInitialView(tabs, "Not An Id", remembered)).toEqual(
      remembered,
    );
  });

  it("a remembered tab this caller doesn't offer falls back to All, keeping the weight", () => {
    const tabs = buildTabs(["codicon", "ph"]);
    expect(
      resolveInitialView(tabs, null, { tab: "fa6", weight: "thin" }),
    ).toEqual({ tab: "all", weight: "thin" });
  });

  it("single-family pickers open on their only family and ignore the remembered view", () => {
    const codicons = buildTabs(["codicon"]);
    expect(
      resolveInitialView(codicons, null, { tab: "ph", weight: "bold" }),
    ).toEqual({ tab: "codicon", weight: "regular" });
    expect(resolveInitialView(codicons, "check", null)).toEqual({
      tab: "codicon",
      weight: "regular",
    });
    const phosphor = buildTabs(["ph"]);
    expect(resolveInitialView(phosphor, "ph:rocket-fill", null)).toEqual({
      tab: "ph",
      weight: "fill",
    });
  });
});
