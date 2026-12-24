import {
  CATEGORY_COLORS,
  CATEGORY_NAMES,
  DEFAULT_CATEGORY_STYLE,
  getCategoryStyle,
  showCategoryDropdown,
} from "../../webview/utils/categoryStyles";

describe("CATEGORY_COLORS", () => {
  it("contains entries for standard color names", () => {
    expect(CATEGORY_COLORS["Red"]).toBeDefined();
    expect(CATEGORY_COLORS["Blue"]).toBeDefined();
    expect(CATEGORY_COLORS["Green"]).toBeDefined();
  });

  it("each entry has bg and color fields", () => {
    for (const key of Object.keys(CATEGORY_COLORS)) {
      expect(CATEGORY_COLORS[key]).toHaveProperty("bg");
      expect(CATEGORY_COLORS[key]).toHaveProperty("color");
    }
  });

  it("each entry has non-empty bg and color values", () => {
    for (const key of Object.keys(CATEGORY_COLORS)) {
      expect(CATEGORY_COLORS[key].bg).toBeTruthy();
      expect(CATEGORY_COLORS[key].color).toBeTruthy();
    }
  });
});

describe("CATEGORY_NAMES", () => {
  it("is the list of keys from CATEGORY_COLORS", () => {
    expect(CATEGORY_NAMES).toEqual(Object.keys(CATEGORY_COLORS));
  });

  it("contains expected color names", () => {
    expect(CATEGORY_NAMES).toContain("Red");
    expect(CATEGORY_NAMES).toContain("Orange");
    expect(CATEGORY_NAMES).toContain("Blue");
    expect(CATEGORY_NAMES).toContain("Green");
  });
});

describe("DEFAULT_CATEGORY_STYLE", () => {
  it("has bg and color fields", () => {
    expect(DEFAULT_CATEGORY_STYLE).toHaveProperty("bg");
    expect(DEFAULT_CATEGORY_STYLE).toHaveProperty("color");
  });
});

describe("getCategoryStyle", () => {
  it("returns the style for a known category", () => {
    const style = getCategoryStyle("Red");
    expect(style).toBe(CATEGORY_COLORS["Red"]);
  });

  it("returns the style for another known category", () => {
    const style = getCategoryStyle("Blue");
    expect(style).toBe(CATEGORY_COLORS["Blue"]);
  });

  it("returns DEFAULT_CATEGORY_STYLE for an unknown category", () => {
    const style = getCategoryStyle("NonExistent");
    expect(style).toBe(DEFAULT_CATEGORY_STYLE);
  });

  it("returns DEFAULT_CATEGORY_STYLE for empty string", () => {
    const style = getCategoryStyle("");
    expect(style).toBe(DEFAULT_CATEGORY_STYLE);
  });
});

describe("showCategoryDropdown", () => {
  let anchor: HTMLElement;
  let onSelect: jest.Mock;

  beforeEach(() => {
    anchor = document.createElement("div");
    document.body.appendChild(anchor);
    onSelect = jest.fn();
    document.querySelectorAll(".cat-dropdown").forEach((el) => el.remove());
  });

  afterEach(() => {
    document.querySelectorAll(".cat-dropdown").forEach((el) => el.remove());
    anchor.remove();
  });

  it("appends a dropdown to the anchor element", () => {
    showCategoryDropdown(anchor, onSelect);
    expect(document.querySelector(".cat-dropdown")).not.toBeNull();
  });

  it("renders a button for each category name", () => {
    showCategoryDropdown(anchor, onSelect);
    const dropdown = document.querySelector(".cat-dropdown")!;
    const buttons = dropdown.querySelectorAll("button");
    expect(buttons.length).toBe(CATEGORY_NAMES.length);
  });

  it("calls onSelect with the category name when a button is clicked", () => {
    showCategoryDropdown(anchor, onSelect);
    const dropdown = document.querySelector(".cat-dropdown")!;
    const firstButton = dropdown.querySelector("button")!;
    firstButton.click();
    expect(onSelect).toHaveBeenCalledWith(CATEGORY_NAMES[0]);
  });

  it("removes the dropdown after a category is selected", () => {
    showCategoryDropdown(anchor, onSelect);
    const dropdown = document.querySelector(".cat-dropdown")!;
    const firstButton = dropdown.querySelector("button")!;
    firstButton.click();
    expect(document.querySelector(".cat-dropdown")).toBeNull();
  });

  it("toggles the dropdown off when called again while already open", () => {
    showCategoryDropdown(anchor, onSelect);
    expect(document.querySelector(".cat-dropdown")).not.toBeNull();
    showCategoryDropdown(anchor, onSelect);
    expect(document.querySelector(".cat-dropdown")).toBeNull();
  });

  it("returns a close function that removes the dropdown", () => {
    const close = showCategoryDropdown(anchor, onSelect);
    expect(document.querySelector(".cat-dropdown")).not.toBeNull();
    close();
    expect(document.querySelector(".cat-dropdown")).toBeNull();
  });

  it("returns a no-op close function when toggled off", () => {
    showCategoryDropdown(anchor, onSelect);
    const close = showCategoryDropdown(anchor, onSelect); // toggles off
    expect(() => close()).not.toThrow();
  });

  it("moves to a second anchor in one click", () => {
    // Bug: clicking another category pill only closed the first dropdown.
    const otherAnchor = document.createElement("button");
    document.body.appendChild(otherAnchor);
    showCategoryDropdown(anchor, onSelect);
    const close = showCategoryDropdown(otherAnchor, onSelect);
    expect(document.querySelectorAll(".cat-dropdown")).toHaveLength(1);
    close();
    otherAnchor.remove();
  });
});
