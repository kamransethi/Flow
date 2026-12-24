import { tableCellAttributes } from "../../webview/extensions/tableCellAttributes";

describe("tableCellAttributes", () => {
  it("defines only panelIcon and bgColor, both defaulting to null", () => {
    const attrs = tableCellAttributes();
    expect(Object.keys(attrs).sort()).toEqual(["bgColor", "panelIcon"]);
    expect(attrs.panelIcon.default).toBeNull();
    expect(attrs.bgColor.default).toBeNull();
  });

  it("round-trips panelIcon through data-panel-icon", () => {
    const attrs = tableCellAttributes();
    const el = document.createElement("td");
    el.setAttribute("data-panel-icon", "ph:rocket-bold");
    expect(attrs.panelIcon.parseHTML(el)).toBe("ph:rocket-bold");
    expect(attrs.panelIcon.renderHTML({ panelIcon: "check" })).toEqual({
      "data-panel-icon": "check",
    });
    expect(attrs.panelIcon.renderHTML({ panelIcon: null })).toEqual({});
  });

  it("round-trips bgColor through an inline background-color", () => {
    const attrs = tableCellAttributes();
    const el = document.createElement("td");
    el.style.backgroundColor = "rgb(1, 2, 3)";
    expect(attrs.bgColor.parseHTML(el)).toBe("rgb(1, 2, 3)");
    expect(attrs.bgColor.renderHTML({ bgColor: "red" })).toEqual({
      style: "background-color: red",
    });
    expect(attrs.bgColor.renderHTML({ bgColor: null })).toEqual({});
  });

  it("merges the parent node's attributes", () => {
    const attrs = tableCellAttributes.call({
      parent: () => ({ colspan: { default: 1 } }),
    });
    expect(attrs).toHaveProperty("colspan");
  });
});
