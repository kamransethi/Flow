import {
  HYSTERESIS_PX,
  planToolbar,
  rowWidth,
  type PlanItem,
  type PlanMetrics,
} from "../../../webview/toolbar/overflowModel";

const item = (
  id: string,
  hideRank: number | null,
  extra: Partial<PlanItem> = {},
): PlanItem => ({ id, group: id, width: 10, hideRank, ...extra });

// Two never-hide items, three ranked items and two labelled ones: 110 px wide.
const ITEMS: PlanItem[] = [
  item("save", null),
  item("bold", null),
  item("present", 1, { end: true }),
  item("export", 2),
  item("redo", 3),
  item("askAi", 4, { width: 30, iconWidth: 10, labelRank: 1 }),
  item("insert", 5, { width: 30, iconWidth: 10, labelRank: 2 }),
];

const hidden = (available: number, items = ITEMS) =>
  [...planToolbar(items, available).hidden].sort();
const iconOnly = (available: number, items = ITEMS) =>
  [...planToolbar(items, available).iconOnly].sort();

describe("planToolbar", () => {
  it("changes nothing when everything fits", () => {
    expect(hidden(110)).toEqual([]);
    expect(iconOnly(110)).toEqual([]);
  });

  it("changes nothing without layout (jsdom)", () => {
    expect(hidden(0)).toEqual([]);
  });

  it("drops labels first, Ask AI before Insert", () => {
    expect(iconOnly(109)).toEqual(["askAi"]);
    expect(hidden(109)).toEqual([]);
    expect(iconOnly(89)).toEqual(["askAi", "insert"]);
    expect(hidden(70)).toEqual([]);
  });

  it("then hides one item at a time by rank", () => {
    expect(hidden(69)).toEqual(["present"]);
    expect(hidden(60)).toEqual(["present"]);
    expect(hidden(59)).toEqual(["export", "present"]);
    expect(hidden(40)).toEqual(["export", "present", "redo"]);
  });

  it("never hides the never-hide set", () => {
    expect(hidden(1)).toEqual(["askAi", "export", "insert", "present", "redo"]);
  });

  it("keeps Table while its rank is null (cursor in a table)", () => {
    const inTable = [...ITEMS, item("table", null)];
    expect(hidden(1, inTable)).not.toContain("table");
    const outside = [...ITEMS, item("table", 0.5)];
    expect(hidden(79, outside)).toEqual(["table"]);
  });

  it("brings an item back only when 8 px more than it needs is free", () => {
    const at = 59;
    const previous = planToolbar(ITEMS, at);
    expect([...previous.hidden].sort()).toEqual(["export", "present"]);
    // 60 px fits with Export back, but not with the 8 px margin.
    const wider = planToolbar(ITEMS, 60, previous);
    expect([...wider.hidden].sort()).toEqual(["export", "present"]);
    const enough = planToolbar(ITEMS, 60 + HYSTERESIS_PX, previous);
    expect([...enough.hidden]).toEqual(["present"]);
  });

  it("hides at once when the row narrows, without waiting for hysteresis", () => {
    const previous = planToolbar(ITEMS, 110);
    expect([...planToolbar(ITEMS, 69, previous).hidden]).toEqual(["present"]);
  });
});

describe("rowWidth", () => {
  const metrics: PlanMetrics = {
    itemGap: 2,
    groupGap: 9,
    rowGap: 8,
    overflowWidth: 20,
    endWidth: 28,
  };
  const items: PlanItem[] = [
    { id: "a", group: "file", width: 28, hideRank: null },
    { id: "b", group: "file", width: 28, hideRank: 2 },
    { id: "c", group: "format", width: 28, hideRank: null },
    { id: "p", group: "view", end: true, width: 28, hideRank: 1 },
  ];

  it("adds item gaps, group separators, the row gap and ⋯", () => {
    const none = { hidden: new Set<string>(), iconOnly: new Set<string>() };
    // file: 28+2+28, sep 9, format 28 | row 8 | view 28 + 2 + ⋯ 28
    expect(rowWidth(items, none, metrics)).toBe(58 + 9 + 28 + 8 + 28 + 2 + 28);
  });

  it("adds » in its own group once something is hidden", () => {
    const plan = { hidden: new Set(["p"]), iconOnly: new Set<string>() };
    expect(rowWidth(items, plan, metrics)).toBe(58 + 9 + 28 + 9 + 20 + 8 + 28);
  });
});
