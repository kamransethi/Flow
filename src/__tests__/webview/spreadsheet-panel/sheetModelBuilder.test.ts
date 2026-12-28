/** Regression: IronCalc rejects 8-digit hex colors; translucent tokens must blend opaque. */
import { resolveSheetColors } from "../../../webview/spreadsheet-panel/sheetModelBuilder";

describe("resolveSheetColors", () => {
  it("blends translucent hex tokens onto the background for IronCalc", () => {
    const vars: Record<string, string> = {
      "--color-bg": "#ffffff",
      "--color-bg-sidebar": "#fafaf9",
      "--color-fg": "#37352f",
      "--color-danger-subtle": "#d32f2f14",
      "--accent-green-light": "#d1fae5",
      "--accent-yellow-light": "#fef3c7",
      "--color-danger": "#b91c1c",
      "--color-success": "#146c2e",
      "--color-warning": "#92400e",
      "--color-bg-subtle": "#8080800f",
    };
    jest.spyOn(window, "getComputedStyle").mockReturnValue({
      getPropertyValue: (name: string) => vars[name] ?? "",
    } as unknown as CSSStyleDeclaration);

    const colors = resolveSheetColors(document.createElement("div"));

    expect(colors).toMatchObject({
      headerBg: "#fafaf9",
      blockedBg: "#fcefef",
      highPriorityBg: "#fcefef",
      readOnlyBg: "#f8f8f8",
    });
    for (const value of Object.values(colors)) {
      expect(value).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
});
