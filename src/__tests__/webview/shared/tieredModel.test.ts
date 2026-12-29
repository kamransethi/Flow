import {
  EMPTY_TIERED_PLAN,
  HYSTERESIS_PX,
  planTieredOverflow,
  sameTieredPlan,
  tieredRowWidth,
  type TieredPlan,
  type TieredPlanItem,
  type TieredPlanMetrics,
} from "../../../webview/shared/overflow/tieredModel";

const metrics: TieredPlanMetrics = { itemGap: 4, groupGap: 8 };

const item = (
  id: string,
  tier: TieredPlanItem["tier"],
  extra: Partial<TieredPlanItem> = {},
): TieredPlanItem => ({
  id,
  group: extra.group ?? "main",
  width: 40,
  tier,
  ...extra,
});

const plan = (
  items: readonly TieredPlanItem[],
  available: number,
  previous?: TieredPlan,
  m: TieredPlanMetrics = metrics,
) => planTieredOverflow(items, available, previous, m);

const ids = (set: ReadonlySet<string>) => [...set].sort();

describe("planTieredOverflow", () => {
  it("changes nothing when everything fits and when there is no layout", () => {
    const items = [
      item("a", "standard"),
      item("b", "decorative"),
      item("c", "essential"),
    ];
    const fits = plan(items, 200);
    expect(ids(fits.hidden)).toEqual([]);
    expect(ids(fits.iconOnly)).toEqual([]);
    expect(ids(fits.compacted)).toEqual([]);
    expect(plan(items, 0)).toEqual(EMPTY_TIERED_PLAN);
  });

  it("drops button labels before folding anything", () => {
    const items = [
      item("label1", "standard", {
        width: 100,
        iconWidth: 28,
        labelRank: 1,
      }),
      item("decorative", "decorative", { width: 40 }),
    ];
    // Fits once the label is dropped (100 -> 28 saves 72), before any fold.
    const result = plan(items, 80);
    expect(ids(result.iconOnly)).toEqual(["label1"]);
    expect(ids(result.hidden)).toEqual([]);
  });

  it("folds by tier: decorative, then secondary, then standard", () => {
    const items = [
      item("commit", "commit", { width: 40 }),
      item("decorative", "decorative", { width: 40 }),
      item("secondary", "secondary", { width: 40 }),
      item("standard", "standard", { width: 40 }),
      item("essential", "essential", { width: 40 }),
    ];
    // 5 items + 4 gaps = 216.
    expect(ids(plan(items, 216).hidden)).toEqual([]);
    expect(ids(plan(items, 172).hidden)).toEqual(["decorative"]);
    expect(ids(plan(items, 128).hidden)).toEqual(["decorative", "secondary"]);
    expect(ids(plan(items, 84).hidden)).toEqual([
      "decorative",
      "secondary",
      "standard",
    ]);
    expect(ids(plan(items, 40).hidden)).toEqual([
      "decorative",
      "essential",
      "secondary",
      "standard",
    ]);
  });

  it("never folds an essential unit containing a neverFold input, but still compacts it", () => {
    const items = [
      item("commit", "commit", { width: 40 }),
      item("page.input", "essential", {
        unit: "page",
        rank: 10,
        width: 70,
        compactWidth: 30,
        neverFold: true,
      }),
      item("page.next", "essential", {
        unit: "page",
        rank: 10,
        width: 40,
      }),
      item("standard", "standard", { rank: 1, width: 40 }),
    ];
    const result = plan(items, 1);
    expect(ids(result.hidden)).toEqual(["standard"]);
    expect(result.hidden.has("page.input")).toBe(false);
    expect(result.hidden.has("page.next")).toBe(false);
    expect(ids(result.compacted)).toEqual(["page.input", "page.next"]);
  });

  it("compacts essential units before folding standard and folds essential last", () => {
    const items = [
      item("commit", "commit", { width: 40 }),
      item("zoomOut", "essential", {
        unit: "zoom",
        rank: 10,
        width: 70,
        compactHidden: true,
      }),
      item("readout", "essential", {
        unit: "zoom",
        rank: 10,
        width: 70,
        compactWidth: 30,
      }),
      item("standard", "standard", { rank: 1, width: 60 }),
    ];
    // Full: 40+70+70+60 + 3 gaps = 252. Compact + standard still visible:
    // 40 + 30 + 60 + 2 gaps = 138. Old standard-before-compact would hide
    // standard before compacting the zoom unit.
    const compacted = plan(items, 140);
    expect(ids(compacted.compacted)).toEqual(["readout", "zoomOut"]);
    expect(ids(compacted.hidden)).toEqual([]);
    // Now standard folds, while the compacted essential unit stays in the bar.
    const standardFolded = plan(items, 100);
    expect(ids(standardFolded.compacted)).toEqual(["readout", "zoomOut"]);
    expect(ids(standardFolded.hidden)).toEqual(["standard"]);
    // Only at the floor does the essential unit itself fold.
    const essentialFolded = plan(items, 60);
    expect(ids(essentialFolded.hidden)).toEqual([
      "readout",
      "standard",
      "zoomOut",
    ]);
  });

  it("drops a non-duplicate decorative filename before any control folds", () => {
    const items = [
      item("commit", "commit", { width: 40 }),
      item("__file", "decorative", { rank: 0, width: 120 }),
      item("count", "decorative", { rank: 1, width: 40 }),
      item("standard", "standard", { rank: 1, width: 40 }),
    ];
    // Full 252; dropping only the 120px filename fits in 130 (128 used).
    const result = plan(items, 130);
    expect(ids(result.hidden)).toEqual(["__file"]);
  });

  it("never folds commit items", () => {
    const items = [
      item("save", "commit", { width: 80 }),
      item("apply", "commit", { width: 80 }),
      item("extra", "standard", { width: 400 }),
    ];
    const result = plan(items, 1);
    expect(result.hidden.has("save")).toBe(false);
    expect(result.hidden.has("apply")).toBe(false);
    expect(result.hidden.has("extra")).toBe(true);
  });

  it("keeps indivisible units together when folding", () => {
    const items = [
      item("prev", "essential", { unit: "page", rank: 1, width: 30 }),
      item("input", "essential", { unit: "page", rank: 1, width: 60 }),
      item("next", "essential", { unit: "page", rank: 1, width: 30 }),
      item("other", "standard", { rank: 1, width: 40 }),
    ];
    // Available fits unit but not the extra standard action.
    const result = plan(items, 140);
    expect(ids(result.hidden)).toEqual(["other"]);
    // Available fits only two of the unit members: atomic unit folds whole.
    const floor = plan(items, 100);
    expect(ids(floor.hidden)).toEqual(["input", "next", "other", "prev"]);
  });

  it("compacts essential units before folding them", () => {
    const items = [
      item("zoomOut", "essential", {
        unit: "zoom",
        rank: 10,
        width: 70,
        compactHidden: true,
      }),
      item("readout", "essential", {
        unit: "zoom",
        rank: 10,
        width: 70,
      }),
      item("zoomIn", "essential", {
        unit: "zoom",
        rank: 10,
        width: 70,
        compactHidden: true,
      }),
      item("page", "essential", { rank: 50, width: 80 }),
    ];
    // Full: 70*3 + 80 + 3 gaps(4) + 1 group? one group -> gaps 4*3 = 12 => 302.
    // Compact zoom hides out/in, leaving readout 70 + page 80 + gap 4 = 154.
    const compacted = plan(items, 160);
    expect(ids(compacted.compacted)).toEqual(["readout", "zoomIn", "zoomOut"]);
    expect(ids(compacted.hidden)).toEqual([]);
    expect(tieredRowWidth(items, compacted, metrics)).toBe(154);
    // Even narrower: the essential zoom unit folds, commit never does.
    const folded = plan(items, 100);
    expect(ids(folded.hidden)).toEqual(["readout", "zoomIn", "zoomOut"]);
  });

  it("ranks items within a tier and brings an item back only after hysteresis", () => {
    const items = [
      item("a", "standard", { rank: 2, width: 40 }),
      item("b", "standard", { rank: 1, width: 40 }),
      item("c", "standard", { rank: 3, width: 40 }),
    ];
    // 3 items + 2 gaps = 128.
    const folded = plan(items, 84);
    expect(ids(folded.hidden)).toEqual(["b"]);
    // Full width is 128; it only comes back with 8px of headroom.
    const held = plan(items, 128, folded);
    expect(ids(held.hidden)).toEqual(["b"]);
    const returned = plan(items, 128 + HYSTERESIS_PX, folded);
    expect(ids(returned.hidden)).toEqual([]);
    expect(sameTieredPlan(held, folded)).toBe(true);
  });

  it("does not wait for hysteresis when narrowing", () => {
    const items = [
      item("a", "standard", { width: 40 }),
      item("b", "standard", { width: 40 }),
    ];
    const wide = plan(items, 100);
    expect(ids(wide.hidden)).toEqual([]);
    expect(ids(plan(items, 50, wide).hidden)).toEqual(["a"]);
  });

  it("uses per-group item and boundary gaps", () => {
    const items = [
      item("a", "commit", { group: "title", width: 10 }),
      item("b", "commit", { group: "primary", width: 20 }),
      item("c", "commit", { group: "primary", width: 20 }),
      item("d", "commit", { group: "zoom", width: 30 }),
    ];
    const custom: TieredPlanMetrics = {
      itemGap: 1,
      groupGap: 2,
      itemGaps: { primary: 8, zoom: 4 },
      groupGaps: { primary: 16, zoom: 17, title: 8 },
    };
    // title 10 + headerGap 16 + primary 20+8+20 + zoom 17 + 30 = 121.
    expect(tieredRowWidth(items, EMPTY_TIERED_PLAN, custom)).toBe(121);
  });
});
