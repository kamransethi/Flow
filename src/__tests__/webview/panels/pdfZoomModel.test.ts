/** PDF zoom readout model (spec 125 WP-C2, UX review P-26). */
import {
  FIT_PAGE,
  FIT_WIDTH,
  ZOOM_LEVELS,
  formatZoom,
  zoomMenuEntries,
} from "../../../webview/core/panelZoom";
import type { MenuItemEntry } from "../../../webview/core/uiDomOverlays";

const items = (scaleValue: string, apply = jest.fn()) =>
  zoomMenuEntries(scaleValue, apply).filter(
    (e): e is MenuItemEntry => e.type === "radio",
  );

describe("formatZoom", () => {
  it.each([
    [1, "100%"],
    [0.5, "50%"],
    [1.254, "125%"],
    [2, "200%"],
  ])("formats %p as %p", (scale, text) => {
    expect(formatZoom(scale)).toBe(text);
  });

  it("falls back to 100% for unusable scales", () => {
    expect(formatZoom(Number.NaN)).toBe("100%");
    expect(formatZoom(0)).toBe("100%");
  });
});

describe("zoomMenuEntries", () => {
  it("offers Fit width, Fit page, then 50% to 200%", () => {
    const entries = zoomMenuEntries("auto", jest.fn());
    expect(
      entries.map((e) => (e.type === "separator" ? "—" : e.label)),
    ).toEqual([
      "Fit width",
      "Fit page",
      "—",
      "50%",
      "75%",
      "100%",
      "125%",
      "150%",
      "200%",
    ]);
    expect(ZOOM_LEVELS[0]).toBe(0.5);
    expect(ZOOM_LEVELS[ZOOM_LEVELS.length - 1]).toBe(2);
  });

  it("checks the current keyword or level", () => {
    expect(items(FIT_WIDTH).find((e) => e.checked)?.label).toBe("Fit width");
    expect(items(FIT_PAGE).find((e) => e.checked)?.label).toBe("Fit page");
    expect(items("1.5").find((e) => e.checked)?.label).toBe("150%");
    expect(items("1.1").some((e) => e.checked)).toBe(false);
  });

  it("applies the pdf.js scale value of the chosen entry", () => {
    const apply = jest.fn();
    const list = items("auto", apply);
    list.find((e) => e.label === "Fit page")?.onSelect?.(list[1]);
    list.find((e) => e.label === "75%")?.onSelect?.(list[0]);
    expect(apply.mock.calls).toEqual([[FIT_PAGE], ["0.75"]]);
  });
});
