import {
  filterOptions,
  groupOptions,
  labelParts,
  moveActive,
  type ComboboxOption,
} from "../../../webview/core/uiComboboxModel";

const opts: ComboboxOption[] = [
  { value: "a", label: "Alpha", group: "Greek" },
  { value: "b", label: "Beta", group: "Greek", keywords: ["second"] },
  { value: "c", label: "Charlie alpha", group: "NATO" },
  { value: "d", label: "Delta", disabled: true },
];

describe("filterOptions", () => {
  it("returns everything for an empty query", () => {
    expect(filterOptions(opts, "  ")).toHaveLength(4);
  });
  it("matches case-insensitively, prefix matches first", () => {
    expect(filterOptions(opts, "ALPHA").map((o) => o.value)).toEqual([
      "a",
      "c",
    ]);
  });
  it("matches keywords and values without showing them", () => {
    expect(filterOptions(opts, "second").map((o) => o.value)).toEqual(["b"]);
    expect(filterOptions(opts, "d").map((o) => o.value)).toContain("d");
  });
  it("drops non-matches", () => {
    expect(filterOptions(opts, "zzz")).toEqual([]);
  });
});

describe("labelParts", () => {
  it("splits around the first match", () => {
    expect(labelParts("Charlie alpha", "alp")).toEqual([
      { text: "Charlie ", match: false },
      { text: "alp", match: true },
      { text: "ha", match: false },
    ]);
  });
  it("returns the whole label when nothing matches", () => {
    expect(labelParts("Beta", "x")).toEqual([{ text: "Beta", match: false }]);
  });
});

describe("groupOptions", () => {
  it("gathers by group in order of first appearance", () => {
    const groups = groupOptions(opts);
    expect(groups.map((g) => g.group)).toEqual(["Greek", "NATO", undefined]);
    expect(groups[0].options.map((o) => o.value)).toEqual(["a", "b"]);
  });
});

describe("moveActive", () => {
  it("wraps and skips disabled options", () => {
    expect(moveActive(-1, "ArrowDown", opts)).toBe(0);
    expect(moveActive(2, "ArrowDown", opts)).toBe(0);
    expect(moveActive(0, "ArrowUp", opts)).toBe(2);
    expect(moveActive(-1, "ArrowUp", opts)).toBe(2);
  });
  it("Home and End jump to the ends", () => {
    expect(moveActive(1, "Home", opts)).toBe(0);
    expect(moveActive(0, "End", opts)).toBe(2);
  });
  it("is -1 when nothing can be active", () => {
    expect(moveActive(0, "ArrowDown", [{ disabled: true }])).toBe(-1);
  });
});
