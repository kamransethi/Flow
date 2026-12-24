/**
 * Mermaid colour scheme: which Mermaid theme each `mermaidColorScheme`
 * value picks in each Flow theme, the flat neo look every scheme pins, the
 * categorical series, the Flow-token scheme's Gantt variables, and the
 * light-only export render.
 */
import mermaid from "mermaid";
import "../../../webview/extensions/mermaid";
import { renderMermaidForExport } from "../../../webview/shared/mermaidExportRenderer";
import {
  buildFlowThemeVariables,
  buildMermaidConfig,
  readMermaidSeries,
  seriesVariables,
} from "../../../webview/extensions/mermaidTheme";

const initialize = jest.mocked(mermaid.initialize);
const render = jest.mocked(mermaid.render);

const TOKENS: Record<string, string> = {
  "--color-bg": "#111111",
  "--color-fg": "#eeeeee",
  "--color-fg-muted": "#aaaaaa",
  "--color-bg-raised": "#222222",
  "--color-bg-sidebar": "#191919",
  "--color-border-strong": "#444444",
  "--color-accent": "#3377ff",
  "--color-danger": "#ff4444",
  "--color-success": "#22aa55",
  "--color-fg-inverse": "#ffffff",
};

const SERIES: Record<string, string> = {
  "--mermaid-series-1": "#101010",
  "--mermaid-series-2": "#202020",
  "--mermaid-series-3": "#303030",
  "--mermaid-series-4": "#404040",
  "--mermaid-series-5": "#505050",
  "--mermaid-series-6": "#606060",
  "--mermaid-series-7": "#707070",
  "--mermaid-series-8": "#808080",
  "--mermaid-series-label": "#fefefe",
};

function setTokens(tokens: Record<string, string>): void {
  const root = document.documentElement;
  for (const name of [...Object.keys(TOKENS), ...Object.keys(SERIES)]) {
    root.style.removeProperty(name);
  }
  for (const [name, value] of Object.entries(tokens)) {
    root.style.setProperty(name, value);
  }
}

function setup(theme: "light" | "dark", scheme?: string): void {
  document.documentElement.setAttribute("data-theme", theme);
  if (scheme) document.documentElement.dataset.mermaidColorScheme = scheme;
  else delete document.documentElement.dataset.mermaidColorScheme;
  initialize.mockClear();
}

function lastConfig(): Record<string, unknown> {
  const calls = initialize.mock.calls;
  return calls[calls.length - 1][0] as Record<string, unknown>;
}

/** Build the config the way mermaid.ts applies it, and record it. */
function initializeMermaid(forceLight = false): void {
  mermaid.initialize(buildMermaidConfig(forceLight));
}

describe("buildMermaidConfig colour scheme", () => {
  beforeEach(() => setTokens({ ...TOKENS, ...SERIES }));
  afterAll(() => setTokens({}));

  const vars = (): Record<string, unknown> =>
    lastConfig().themeVariables as Record<string, unknown>;

  it.each([
    ["light", "default"],
    ["dark", "dark"],
  ] as const)("default scheme in %s uses the built-in %s theme", (t, name) => {
    setup(t);
    initializeMermaid();
    const config = lastConfig();
    expect(config.theme).toBe(name);
    expect(config.securityLevel).toBe("strict");
    expect(config.fontFamily).toBe("inherit");
    expect(config.suppressErrorRendering).toBe(true);
    expect(vars()).toMatchObject({
      background: "#111111",
      textColor: "#eeeeee",
    });
  });

  it("default scheme takes the Flow series in dark only", () => {
    setup("dark");
    initializeMermaid();
    expect(vars()).toMatchObject({
      cScale0: "#101010",
      pie1: "#101010",
      cScaleLabel0: "#fefefe",
      pieStrokeColor: "#111111",
    });
    setup("light");
    initializeMermaid();
    expect(vars().cScale0).toBeUndefined();
    expect(vars().pie1).toBeUndefined();
  });

  it.each([
    "default",
    "flow",
    "neutral",
    "forest",
    "minimal",
    "elegant",
    "contemporary",
    "blueprint",
  ])("%s pins the flat neo look in both Flow themes", (s) => {
    for (const t of ["light", "dark"] as const) {
      setup(t, s);
      initializeMermaid();
      const config = lastConfig();
      expect(config.look).toBe("neo");
      expect(vars().dropShadow).toBe("");
      expect(vars().useGradient).toBe(false);
      expect(config.themeCSS).toContain('[filter*="drop-shadow"]');
    }
  });

  it.each(["neutral", "forest"])(
    "%s is Mermaid's own theme in light and a --mermaid-* palette in dark",
    (s) => {
      setup("light", s);
      initializeMermaid();
      expect(lastConfig().theme).toBe(s);

      const root = document.documentElement;
      root.style.setProperty("--mermaid-surface", "#0a0b0c");
      root.style.setProperty("--mermaid-fg", "#f0f1f2");
      setup("dark", s);
      initializeMermaid();
      expect(lastConfig().theme).toBe("base");
      expect(vars()).toMatchObject({
        darkMode: true,
        primaryColor: "#0a0b0c",
        primaryTextColor: "#f0f1f2",
        cScale0: "#101010",
      });
      root.style.removeProperty("--mermaid-surface");
      root.style.removeProperty("--mermaid-fg");
    },
  );

  it.each(["minimal", "elegant", "contemporary", "blueprint"])(
    "%s preset is a flat base theme with thin strokes, per Flow theme",
    (s) => {
      for (const t of ["light", "dark"] as const) {
        setup(t, s);
        initializeMermaid();
        const config = lastConfig();
        expect(config.theme).toBe("base");
        expect(vars().darkMode).toBe(t === "dark");
        expect(config.themeCSS).toContain("stroke-width: 1px");
        expect(vars().pie8).toBe("#808080");
      }
    },
  );

  it("a preset reads its palette from the --mermaid-* tokens", () => {
    const root = document.documentElement;
    root.style.setProperty("--mermaid-bg", "#010203");
    root.style.setProperty("--mermaid-fg", "#aabbcc");
    root.style.setProperty("--mermaid-border", "#112233");
    setup("light", "minimal");
    initializeMermaid();
    expect(vars().background).toBe("#010203");
    expect(vars().textColor).toBe("#aabbcc");
    expect(vars().primaryBorderColor).toBe("#112233");
    for (const n of ["bg", "fg", "border"]) {
      root.style.removeProperty(`--mermaid-${n}`);
    }
  });

  it("falls back to the default scheme for an unknown value", () => {
    setup("light", "bogus");
    initializeMermaid();
    expect(lastConfig().theme).toBe("default");
  });

  it("flow scheme uses the base theme with token-derived variables", () => {
    setup("dark", "flow");
    initializeMermaid();
    const config = lastConfig();
    expect(config.theme).toBe("base");
    expect(vars()).toMatchObject({
      darkMode: true,
      primaryColor: "#222222",
      lineColor: "#aaaaaa",
      pie1: "#101010",
    });
  });

  it("resolves the Flow theme and tokens from a content scope element", () => {
    setup("dark");
    const scope = document.createElement("div");
    scope.setAttribute("data-theme", "light");
    document.body.appendChild(scope);
    try {
      mermaid.initialize(buildMermaidConfig(false, scope));
      expect(lastConfig().theme).toBe("default");
    } finally {
      scope.remove();
    }
  });

  it("forceLight ignores the theme and the scheme, and stays flat", () => {
    setup("dark", "flow");
    initializeMermaid(true);
    const config = lastConfig();
    expect(config.theme).toBe("default");
    expect(config.look).toBe("neo");
    expect(config.themeVariables).toEqual({
      dropShadow: "",
      useGradient: false,
    });
  });
});

describe("Mermaid categorical series", () => {
  afterAll(() => setTokens({}));

  it("is null until every series token resolves", () => {
    setTokens({ "--mermaid-series-1": "#101010" });
    expect(
      readMermaidSeries(getComputedStyle(document.documentElement)),
    ).toBeNull();
    setTokens(SERIES);
    expect(
      readMermaidSeries(getComputedStyle(document.documentElement)),
    ).toEqual({
      fills: Object.values(SERIES).slice(0, 8),
      label: "#fefefe",
    });
  });

  it("fills all 12 Mermaid slots by cycling the 8 colours", () => {
    const fills = Object.values(SERIES).slice(0, 8);
    const vars = seriesVariables(
      { fills, label: "#fefefe" },
      { bg: "#000000", fg: "#ffffff", border: "#777777" },
    );
    expect(vars.cScale8).toBe(fills[0]);
    expect(vars.pie12).toBe(fills[3]);
    expect(vars.git7).toBe(fills[7]);
    expect(vars.gitBranchLabel0).toBe("#fefefe");
    expect(vars.pieOpacity).toBe("1");
  });

  it("adds nothing without a series", () => {
    expect(seriesVariables(null, { bg: "", fg: "", border: "" })).toEqual({});
  });
});

describe("flow scheme Gantt variables", () => {
  const GANTT = [
    "excludeBkgColor",
    "altSectionBkgColor",
    "sectionBkgColor",
    "sectionBkgColor2",
    "gridColor",
    "taskBkgColor",
    "taskBorderColor",
    "taskTextColor",
    "taskTextLightColor",
    "taskTextDarkColor",
    "taskTextOutsideColor",
    "doneTaskBkgColor",
    "doneTaskBorderColor",
    "activeTaskBkgColor",
    "activeTaskBorderColor",
    "todayLineColor",
    "critBkgColor",
    "critBorderColor",
  ];

  it("sets every Gantt variable when the tokens resolve", () => {
    setTokens(TOKENS);
    const vars = buildFlowThemeVariables(
      getComputedStyle(document.documentElement),
      true,
    );
    for (const name of GANTT) expect(vars[name]).toMatch(/^#/);
  });

  it("drops empty values because Mermaid throws on empty colours", () => {
    setTokens({});
    const vars = buildFlowThemeVariables(
      getComputedStyle(document.documentElement),
      false,
    );
    // `dropShadow: ""` is deliberate (no node shadow); every colour is dropped.
    const { dropShadow, ...colours } = vars;
    expect(dropShadow).toBe("");
    expect(vars.pie1).toBeUndefined();
    for (const value of Object.values(colours)) expect(value).not.toBe("");
    expect(vars.gridColor).toBeUndefined();
    expect(vars.darkMode).toBe(false);
  });
});

describe("renderMermaidForExport", () => {
  it("renders with the light default theme while the editor is dark", async () => {
    setTokens(TOKENS);
    setup("dark", "flow");
    let themeAtRender: unknown;
    render.mockImplementationOnce(async () => {
      themeAtRender = lastConfig().theme;
      return { svg: "<svg></svg>", diagramType: "flowchart" };
    });
    const svg = await renderMermaidForExport("graph LR\nA-->B");
    expect(svg).toBe("<svg></svg>");
    expect(themeAtRender).toBe("default");
    expect(lastConfig().themeVariables).toEqual({
      dropShadow: "",
      useGradient: false,
    });
  });

  it("returns null for empty or unrenderable source", async () => {
    expect(await renderMermaidForExport("   ")).toBeNull();
    render.mockRejectedValueOnce(new Error("bad"));
    expect(await renderMermaidForExport("nonsense")).toBeNull();
  });
});
