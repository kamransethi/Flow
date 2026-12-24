/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * Mermaid configuration per colour scheme (`mermaidColorScheme` setting),
 * kept apart from the Mermaid node extension.
 *
 * Builds the config only; mermaid.ts applies it. Never import the mermaid
 * runtime here: the build redirects `mermaid` to the single global copy
 * (dist/mermaid.min.js) only for mermaid.ts, so a runtime import here
 * bundles a second Mermaid whose config the renders never see.
 */

import type { MermaidConfig } from "mermaid";
import { getFlowTheme } from "../shared/flowTheme";
import { getMermaidColorScheme } from "../shared/mermaidScheme";
import {
  MERMAID_PRESET_CSS,
  isMermaidPreset,
  type MermaidPalette,
} from "./mermaidPresets";

type ThemeVariables = Record<string, string | boolean>;

/** Categorical colours: pie slices, mindmap/timeline branches, git branches. */
export interface MermaidSeries {
  fills: string[];
  /** Text drawn on a series fill. */
  label: string;
}

/** Number of `--mermaid-series-*` tokens. */
const SERIES_SIZE = 8;
/** Mermaid's THEME_COLOR_LIMIT: cScale0-11 and pie1-12. */
const MERMAID_SCALE_SIZE = 12;
const MERMAID_GIT_SIZE = 8;

/**
 * Flat look on every scheme: Mermaid 12's built-in themes add gradient
 * borders and a light drop shadow (a grey glow on dark), and its `neo`
 * look adds an offset shadow to sequence actors through an SVG filter.
 */
const FLAT_VARIABLES = { dropShadow: "", useGradient: false } as const;
const FLAT_CSS = '[filter*="drop-shadow"] { filter: none; }';

/**
 * Read a CSS custom property; "" when it is not resolved yet (e.g. during
 * early module initialisation before the stylesheet has loaded).
 */
function cssVar(styles: CSSStyleDeclaration, name: string): string {
  return styles.getPropertyValue(name).trim();
}

/** Drop empty values: Mermaid's colour parser throws on empty strings. */
function dropEmpty(colours: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(colours).filter(([, value]) => value !== ""),
  );
}

/** The active `--mermaid-series-*` tokens; null until they all resolve. */
export function readMermaidSeries(
  styles: CSSStyleDeclaration,
): MermaidSeries | null {
  const fills = Array.from({ length: SERIES_SIZE }, (_, i) =>
    cssVar(styles, `--mermaid-series-${i + 1}`),
  );
  const label = cssVar(styles, "--mermaid-series-label");
  if (!label || fills.some((fill) => fill === "")) return null;
  return { fills, label };
}

/**
 * Series variables for one palette. Mermaid re-applies every override after
 * deriving its colours, so these win over its darkMode darkening of the
 * cScale and git colours (which turns mindmap branches black on dark).
 */
export function seriesVariables(
  series: MermaidSeries | null,
  palette: Pick<MermaidPalette, "bg" | "fg" | "border">,
): Record<string, string> {
  if (!series) return {};
  const { fills, label } = series;
  const vars: Record<string, string> = {};
  for (let i = 0; i < MERMAID_SCALE_SIZE; i++) {
    const fill = fills[i % fills.length];
    vars[`cScale${i}`] = fill;
    // The inverse draws an underline under mindmap nodes; match the fill.
    vars[`cScaleInv${i}`] = fill;
    vars[`cScaleLabel${i}`] = label;
    vars[`pie${i + 1}`] = fill;
  }
  for (let i = 0; i < MERMAID_GIT_SIZE; i++) {
    vars[`git${i}`] = fills[i % fills.length];
    vars[`gitBranchLabel${i}`] = label;
  }
  return dropEmpty({
    ...vars,
    pieOpacity: "1",
    pieStrokeColor: palette.bg,
    pieStrokeWidth: "2px",
    pieOuterStrokeColor: palette.border,
    pieOuterStrokeWidth: "1px",
    pieSectionTextColor: label,
    pieTitleTextColor: palette.fg,
    pieLegendTextColor: palette.fg,
  });
}

/**
 * Theme variables derived from the Flow tokens (the `flow` scheme). Only the
 * `base` theme honours them; every variable not set here falls back to
 * Mermaid's light literals, so the Gantt, section and task colours are listed
 * explicitly. Unresolved tokens are dropped so Mermaid derives that colour.
 */
export function buildFlowThemeVariables(
  styles: CSSStyleDeclaration,
  dark: boolean,
): ThemeVariables {
  const bg = cssVar(styles, "--color-bg");
  const fg = cssVar(styles, "--color-fg");
  return themeVariablesFromPalette(
    {
      bg,
      fg,
      muted: cssVar(styles, "--color-fg-muted") || fg,
      surface: cssVar(styles, "--color-bg-raised"),
      subtle: cssVar(styles, "--color-bg-sidebar"),
      border: cssVar(styles, "--color-border-strong"),
      accent: cssVar(styles, "--color-accent"),
      danger: cssVar(styles, "--color-danger"),
      success: cssVar(styles, "--color-success"),
      inverse: cssVar(styles, "--color-fg-inverse") || bg,
    },
    dark,
    readMermaidSeries(styles),
  );
}

/**
 * The active `--mermaid-*` palette: a preset, or neutral and forest in
 * dark (Mermaid ships those two light only).
 */
export function buildPresetThemeVariables(
  styles: CSSStyleDeclaration,
  dark: boolean,
): ThemeVariables {
  const token = (name: string) => cssVar(styles, `--mermaid-${name}`);
  return themeVariablesFromPalette(
    {
      bg: token("bg"),
      fg: token("fg"),
      muted: token("muted"),
      surface: token("surface"),
      subtle: token("subtle"),
      border: token("border"),
      accent: token("accent"),
      danger: token("danger"),
      success: token("success"),
      inverse: token("inverse"),
    },
    dark,
    readMermaidSeries(styles),
  );
}

/**
 * The `base`-theme variables for one palette. Shared by the `flow` scheme
 * (palette read from the Flow tokens) and the `--mermaid-*` palettes.
 * Empty colours are dropped so Mermaid derives them.
 */
export function themeVariablesFromPalette(
  palette: MermaidPalette,
  dark: boolean,
  series: MermaidSeries | null = null,
): ThemeVariables {
  const { bg, fg, muted, surface, subtle, border } = palette;
  const { accent, danger, success, inverse } = palette;

  return {
    darkMode: dark,
    ...FLAT_VARIABLES,
    ...dropEmpty({
      background: bg,
      mainBkg: surface,
      primaryColor: surface,
      primaryBorderColor: border,
      primaryTextColor: fg,
      secondaryColor: subtle,
      secondaryBorderColor: border,
      secondaryTextColor: fg,
      tertiaryColor: subtle,
      tertiaryBorderColor: border,
      tertiaryTextColor: fg,
      nodeBorder: border,
      nodeTextColor: fg,
      lineColor: muted,
      arrowheadColor: muted,
      textColor: fg,
      titleColor: fg,
      edgeLabelBackground: bg,
      clusterBkg: subtle,
      clusterBorder: border,
      actorBorder: border,
      actorTextColor: fg,
      actorBkg: surface,
      actorLineColor: muted,
      labelBoxBkg: surface,
      labelBoxBorderColor: border,
      labelTextColor: fg,
      signalColor: muted,
      signalTextColor: fg,
      noteBorderColor: accent,
      noteBkgColor: subtle,
      noteTextColor: fg,
      // ER attribute rows and class/ER relation labels.
      rowOdd: surface,
      rowEven: subtle,
      relationColor: muted,
      relationLabelBackground: bg,
      relationLabelColor: fg,
      // Git commit and tag labels.
      commitLabelColor: fg,
      commitLabelBackground: subtle,
      tagLabelColor: fg,
      tagLabelBackground: subtle,
      tagLabelBorder: border,
      // Gantt: sections, grid, tasks, today line, critical path.
      excludeBkgColor: subtle,
      altSectionBkgColor: bg,
      sectionBkgColor: subtle,
      sectionBkgColor2: surface,
      gridColor: border,
      taskBkgColor: accent,
      taskBorderColor: border,
      taskTextColor: inverse,
      taskTextLightColor: inverse,
      taskTextDarkColor: fg,
      taskTextOutsideColor: fg,
      taskTextClickableColor: accent,
      doneTaskBkgColor: success,
      doneTaskBorderColor: border,
      activeTaskBkgColor: surface,
      activeTaskBorderColor: accent,
      todayLineColor: danger,
      critBkgColor: danger,
      critBorderColor: danger,
    }),
    ...seriesVariables(series, palette),
  };
}

/**
 * The Mermaid config for the chosen colour scheme and Flow theme.
 *
 * Every scheme pins the `neo` look (Mermaid 12 picks a look and a theme per
 * diagram type otherwise) and renders flat. `default` is Mermaid's built-in
 * `default` (light) or `dark` theme with the Flow background and text, plus
 * the Flow series in dark; `neutral` and `forest` are Mermaid's own themes
 * in light and `--mermaid-*` palettes in dark; `flow` is the token-derived
 * `base` theme; `minimal`, `elegant`, `contemporary` and `blueprint` are
 * curated flat `base` presets (mermaidPresets.ts). `forceLight` is the
 * export path: always the light built-in theme, whatever the editor theme
 * or setting. Built before every render, by which time the tokens resolve.
 */
export function buildMermaidConfig(
  forceLight = false,
  scopeEl?: Element | null,
): MermaidConfig {
  const scope = scopeEl ?? document.documentElement;
  const styles = getComputedStyle(scope);
  // Mermaid palette tokens are declared on <html> keyed by the colour scheme
  // and theme; a marked content scope carries the scheme itself, so its tokens
  // resolve against the content theme instead of the chrome theme.
  const paletteStyles = scope.hasAttribute("data-mermaid-color-scheme")
    ? styles
    : getComputedStyle(document.documentElement);
  const dark = !forceLight && getFlowTheme(scope) === "dark";
  const scheme = forceLight ? "default" : getMermaidColorScheme();

  const common = {
    startOnLoad: false,
    securityLevel: "strict",
    fontFamily: "inherit",
    suppressErrorRendering: true,
    look: "neo",
    themeCSS: FLAT_CSS,
  } as const;

  if (forceLight) {
    return { ...common, theme: "default", themeVariables: FLAT_VARIABLES };
  }
  if (scheme === "flow") {
    return {
      ...common,
      theme: "base",
      themeVariables: buildFlowThemeVariables(styles, dark),
    };
  }
  if (isMermaidPreset(scheme)) {
    return {
      ...common,
      theme: "base",
      themeVariables: buildPresetThemeVariables(paletteStyles, dark),
      themeCSS: `${FLAT_CSS} ${MERMAID_PRESET_CSS}`,
    };
  }
  if (dark && (scheme === "neutral" || scheme === "forest")) {
    return {
      ...common,
      theme: "base",
      themeVariables: buildPresetThemeVariables(paletteStyles, dark),
    };
  }

  const bg = cssVar(styles, "--color-bg");
  const fg = cssVar(styles, "--color-fg");
  const flowColours = dropEmpty({ background: bg, textColor: fg });
  if (scheme === "default" && dark) {
    return {
      ...common,
      theme: "dark",
      themeVariables: {
        ...FLAT_VARIABLES,
        ...flowColours,
        ...seriesVariables(readMermaidSeries(paletteStyles), {
          bg,
          fg,
          border: cssVar(styles, "--color-border-strong"),
        }),
      },
    };
  }
  return {
    ...common,
    theme: scheme === "default" ? "default" : scheme,
    themeVariables: { ...FLAT_VARIABLES, ...flowColours },
  };
}
