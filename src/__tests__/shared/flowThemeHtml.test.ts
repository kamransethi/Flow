import {
  chromeThemeFor,
  contentThemeFor,
  flowBodyThemeAttr,
  flowHtmlAttrs,
  isFlowThemeMode,
  themeSourceAttr,
  toFlowTheme,
  toFlowThemeMode,
  toThemeSource,
} from "../../shared/flowThemeHtml";
import {
  isFlowThemePreset,
  toFlowThemePreset,
} from "../../shared/flowThemePresets";

describe("flowThemeHtml", () => {
  it("narrows anything but 'dark' to light", () => {
    expect(toFlowTheme("dark")).toBe("dark");
    expect(toFlowTheme("light")).toBe("light");
    expect(toFlowTheme('"><script>')).toBe("light");
    expect(toFlowTheme(undefined)).toBe("light");
  });

  it("narrows modes and falls back to Daylight", () => {
    expect(isFlowThemeMode("light")).toBe(true);
    expect(isFlowThemeMode("evening")).toBe(true);
    expect(isFlowThemeMode("dark")).toBe(true);
    expect(isFlowThemeMode("sepia")).toBe(false);
    expect(toFlowThemeMode("evening")).toBe("evening");
    expect(toFlowThemeMode("dark")).toBe("dark");
    expect(toFlowThemeMode("sepia")).toBe("light");
    expect(toFlowThemeMode(undefined)).toBe("light");
  });

  it("maps each mode to its chrome and content themes", () => {
    expect(chromeThemeFor("light")).toBe("light");
    expect(chromeThemeFor("evening")).toBe("dark");
    expect(chromeThemeFor("dark")).toBe("dark");
    expect(contentThemeFor("light")).toBe("light");
    expect(contentThemeFor("evening")).toBe("light");
    expect(contentThemeFor("dark")).toBe("dark");
  });

  it("narrows presets and falls back to the original Flow palette", () => {
    expect(isFlowThemePreset("flow")).toBe(true);
    expect(isFlowThemePreset("warm-editorial")).toBe(true);
    expect(isFlowThemePreset("sepia")).toBe(false);
    expect(toFlowThemePreset("cupertino-crisp")).toBe("cupertino-crisp");
    expect(toFlowThemePreset('x" onload="y')).toBe("flow");
    expect(toFlowThemePreset(undefined)).toBe("flow");
  });

  it("renders html attributes with data-theme, data-theme-preset, data-flow-mode and color-scheme", () => {
    expect(flowHtmlAttrs("dark")).toBe(
      'lang="en" data-theme="dark" data-theme-preset="flow" data-flow-mode="dark" style="color-scheme:dark"',
    );
    expect(flowHtmlAttrs("light", "warm-editorial")).toBe(
      'lang="en" data-theme="light" data-theme-preset="warm-editorial" data-flow-mode="light" style="color-scheme:light"',
    );
    expect(flowHtmlAttrs("evening", "nordic-paper")).toBe(
      'lang="en" data-theme="dark" data-theme-preset="nordic-paper" data-flow-mode="evening" style="color-scheme:dark"',
    );
    expect(flowHtmlAttrs("nope", 'x" onload="y')).toContain(
      'data-theme="light" data-theme-preset="flow" data-flow-mode="light"',
    );
  });

  it("renders the body attributes from the validated unions", () => {
    expect(flowBodyThemeAttr("dark")).toBe(
      'data-theme="dark" data-theme-preset="flow" data-flow-mode="dark"',
    );
    expect(flowBodyThemeAttr("light", "nordic-paper")).toBe(
      'data-theme="light" data-theme-preset="nordic-paper" data-flow-mode="light"',
    );
    expect(flowBodyThemeAttr("evening", "nordic-paper")).toBe(
      'data-theme="dark" data-theme-preset="nordic-paper" data-flow-mode="evening"',
    );
    expect(flowBodyThemeAttr('x" onload="y', "bogus")).toBe(
      'data-theme="light" data-theme-preset="flow" data-flow-mode="light"',
    );
  });

  it("defaults the theme source to vscode and only accepts 'flow' otherwise", () => {
    expect(toThemeSource(undefined)).toBe("vscode");
    expect(toThemeSource("vscode")).toBe("vscode");
    expect(toThemeSource("flow")).toBe("flow");
    expect(toThemeSource('x" onload="y')).toBe("vscode");
  });

  it("renders data-theme-source only for the vscode source", () => {
    expect(themeSourceAttr("vscode")).toBe(' data-theme-source="vscode"');
    expect(themeSourceAttr("flow")).toBe("");
  });
});
