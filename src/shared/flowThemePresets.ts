/**
 * Curated Flow theme presets (spec 001-themes, ADR 0004).
 *
 * `flow.theme` chooses the Daylight/Evening/Night mode; `flow.themePreset`
 * chooses a palette family. `"flow"` keeps the original Flow mappings and is
 * the default.
 * `scripts/generate-theme-presets.js` emits the preset CSS from this catalog;
 * a parity test fails when the generated files are stale.
 */

export type CuratedThemePresetId =
  | "cupertino-crisp"
  | "executive-navy"
  | "warm-editorial"
  | "obsidian-craft"
  | "nordic-paper"
  | "fintech-slate"
  | "monochrome-void"
  | "emerald-strategy"
  | "rose-lumiere"
  | "lavender-atelier";

export type FlowThemePresetId = "flow" | CuratedThemePresetId;

/** The persisted `flow.theme` modes: Daylight, Evening, Night. */
export type FlowThemeMode = "light" | "evening" | "dark";

export interface FlowThemeSyntaxPalette {
  fg: string;
  comment: string;
  keyword: string;
  string: string;
  number: string;
  fn: string;
  tag: string;
  symbol: string;
}

export interface FlowThemeModePalette {
  /** Spec tokens: Canvas, Surface, Border, Text, Muted, Accent. */
  bg: string;
  surface: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  /** Accessible solid fill for primary actions and checked controls (pairs with onAccent). */
  accentSolid: string;
  /** Accessible accent for text on both canvas and surface. */
  accentInk: string;
  /** Text and glyphs on a solid accent fill. */
  onAccent: string;
  codeBg: string;
  syntax: FlowThemeSyntaxPalette;
}

export interface FlowThemePresetDefinition {
  id: CuratedThemePresetId;
  name: string;
  inspiredBy: string;
  vibe: string;
  light: FlowThemeModePalette;
  dark: FlowThemeModePalette;
}

/** Swatches shown in the status-bar theme picker card. */
export interface FlowThemePreviewPalette {
  bg: string;
  surface: string;
  border: string;
  text: string;
  accent: string;
}

export interface FlowThemePickerOption {
  id: FlowThemePresetId;
  name: string;
  light: FlowThemePreviewPalette;
  dark: FlowThemePreviewPalette;
}

const FLOW_DEFAULT_PREVIEW: Record<"light" | "dark", FlowThemePreviewPalette> =
  {
    light: {
      bg: "#FFFFFF",
      surface: "#FAFAF9",
      border: "#E9E9E7",
      text: "#37352F",
      accent: "#155DFF",
    },
    dark: {
      bg: "#1F1E1B",
      surface: "#1C1B18",
      border: "#34322D",
      text: "#E6E1D8",
      accent: "#78A4FF",
    },
  };

export const FLOW_THEME_PRESETS: readonly FlowThemePresetDefinition[] = [
  {
    id: "cupertino-crisp",
    name: "Cupertino Crisp",
    inspiredBy: "Apple",
    vibe: "Spacious, distraction-free, ultra-clean.",
    light: {
      bg: "#FFFFFF",
      surface: "#F5F5F7",
      border: "#E5E5EA",
      text: "#1D1D1F",
      muted: "#86868B",
      accent: "#0071E3",
      accentSolid: "#006CDA",
      accentInk: "#0168D0",
      onAccent: "#FFFFFF",
      codeBg: "#F5F5F7",
      syntax: {
        fg: "#1D1D1F",
        comment: "#6E6E73",
        keyword: "#9B2393",
        string: "#B02A1E",
        number: "#1C4FB8",
        fn: "#0B5C99",
        tag: "#1F7A3D",
        symbol: "#8A4B00",
      },
    },
    dark: {
      bg: "#1C1C1E",
      surface: "#2C2C2E",
      border: "#38383A",
      text: "#F5F5F7",
      muted: "#98989D",
      accent: "#0A84FF",
      accentSolid: "#006CDA",
      accentInk: "#3599FE",
      onAccent: "#FFFFFF",
      codeBg: "#242426",
      syntax: {
        fg: "#F5F5F7",
        comment: "#8E8E93",
        keyword: "#FF7AB2",
        string: "#FF8A75",
        number: "#D9C97C",
        fn: "#64D2FF",
        tag: "#ACF2BD",
        symbol: "#FFB86C",
      },
    },
  },
  {
    id: "executive-navy",
    name: "Executive Navy",
    inspiredBy: "McKinsey",
    vibe: "Authoritative, structured, boardroom-ready.",
    light: {
      bg: "#F8F9FA",
      surface: "#EDF1F5",
      border: "#D8E0E8",
      text: "#051C2C",
      muted: "#52606D",
      accent: "#2251FF",
      accentSolid: "#2251FF",
      accentInk: "#2150FF",
      onAccent: "#FFFFFF",
      codeBg: "#EDF1F5",
      syntax: {
        fg: "#051C2C",
        comment: "#5B6B7A",
        keyword: "#7A2BC2",
        string: "#0B6B55",
        number: "#0B5CAD",
        fn: "#1D4ED8",
        tag: "#0C6B58",
        symbol: "#9A4B0B",
      },
    },
    dark: {
      bg: "#051C2C",
      surface: "#0A2A40",
      border: "#163E59",
      text: "#F0F4F8",
      muted: "#829AB1",
      accent: "#4D7CFF",
      accentSolid: "#265FFF",
      accentInk: "#628CFE",
      onAccent: "#FFFFFF",
      codeBg: "#0A2A40",
      syntax: {
        fg: "#F0F4F8",
        comment: "#7E97AA",
        keyword: "#C4A7FF",
        string: "#7EE0C3",
        number: "#7CC0FF",
        fn: "#9DB7FF",
        tag: "#7DE2B8",
        symbol: "#FFC078",
      },
    },
  },
  {
    id: "warm-editorial",
    name: "Warm Editorial",
    inspiredBy: "Rose / Anthropic",
    vibe: "Calm, literary, easy on the eyes.",
    light: {
      bg: "#FAF7F5",
      surface: "#F2ECE7",
      border: "#E4DBD3",
      text: "#2C2A29",
      muted: "#7A726D",
      accent: "#C86D51",
      accentSolid: "#B05438",
      accentInk: "#965743",
      onAccent: "#FFFFFF",
      codeBg: "#F2ECE7",
      syntax: {
        fg: "#2C2A29",
        comment: "#726A63",
        keyword: "#A4497A",
        string: "#5C7137",
        number: "#9B5732",
        fn: "#76549C",
        tag: "#387365",
        symbol: "#965A28",
      },
    },
    dark: {
      bg: "#1E1B1A",
      surface: "#292524",
      border: "#3A3432",
      text: "#EAE3DD",
      muted: "#9E938C",
      accent: "#E0896E",
      accentSolid: "#BC4B28",
      accentInk: "#E0896E",
      onAccent: "#FFFFFF",
      codeBg: "#292524",
      syntax: {
        fg: "#EAE3DD",
        comment: "#9E938C",
        keyword: "#E79AC7",
        string: "#B8CE8B",
        number: "#F0B67D",
        fn: "#C6A7E8",
        tag: "#7FCDB7",
        symbol: "#F2B27A",
      },
    },
  },
  {
    id: "obsidian-craft",
    name: "Obsidian Craft",
    inspiredBy: "Linear",
    vibe: "Sleek, high-contrast, precision engineering.",
    light: {
      bg: "#FAFAFA",
      surface: "#F0F1F4",
      border: "#E2E4E9",
      text: "#18191D",
      muted: "#6C707E",
      accent: "#5E6AD2",
      accentSolid: "#5864D0",
      accentInk: "#525EC4",
      onAccent: "#FFFFFF",
      codeBg: "#F0F1F4",
      syntax: {
        fg: "#18191D",
        comment: "#6A6E7A",
        keyword: "#7C3AED",
        string: "#0F766E",
        number: "#4338CA",
        fn: "#2563EB",
        tag: "#047857",
        symbol: "#AC500A",
      },
    },
    dark: {
      bg: "#0F1012",
      surface: "#18191D",
      border: "#272930",
      text: "#E2E4E9",
      muted: "#8A8F9E",
      accent: "#737FE6",
      accentSolid: "#5362E0",
      accentInk: "#737FE6",
      onAccent: "#FFFFFF",
      codeBg: "#18191D",
      syntax: {
        fg: "#E2E4E9",
        comment: "#7E8496",
        keyword: "#C4A7FF",
        string: "#6EE7B7",
        number: "#93C5FD",
        fn: "#7DD3FC",
        tag: "#86EFAC",
        symbol: "#FCD34D",
      },
    },
  },
  {
    id: "nordic-paper",
    name: "Nordic Paper",
    inspiredBy: "Notion / iA Writer",
    vibe: "Minimalist, tactile, pure typography.",
    light: {
      bg: "#F7F6F3",
      surface: "#EFECE6",
      border: "#E3DFD7",
      text: "#37352F",
      muted: "#787774",
      accent: "#2EAADC",
      accentSolid: "#1A779C",
      accentInk: "#316F85",
      onAccent: "#FFFFFF",
      codeBg: "#EFECE6",
      syntax: {
        fg: "#37352F",
        comment: "#6C6962",
        keyword: "#9A4668",
        string: "#587049",
        number: "#3B6C9A",
        fn: "#4F5DA8",
        tag: "#307369",
        symbol: "#8D622E",
      },
    },
    dark: {
      bg: "#191919",
      surface: "#222222",
      border: "#303030",
      text: "#D4D4D4",
      muted: "#8A8A8A",
      accent: "#45B8E8",
      accentSolid: "#1477A0",
      accentInk: "#45B8E8",
      onAccent: "#FFFFFF",
      codeBg: "#222222",
      syntax: {
        fg: "#D4D4D4",
        comment: "#8A8A8A",
        keyword: "#E59BB8",
        string: "#A7C99A",
        number: "#8EC5EA",
        fn: "#AAB3F2",
        tag: "#83D1C2",
        symbol: "#DEB07A",
      },
    },
  },
  {
    id: "fintech-slate",
    name: "Fintech Slate",
    inspiredBy: "Stripe",
    vibe: "Polished, sharp, modern technical documentation.",
    light: {
      bg: "#F6F9FC",
      surface: "#EBF1F6",
      border: "#D8E2EC",
      text: "#0A2540",
      muted: "#425466",
      accent: "#635BFF",
      accentSolid: "#5C54FF",
      accentInk: "#534EEF",
      onAccent: "#FFFFFF",
      codeBg: "#EBF1F6",
      syntax: {
        fg: "#0A2540",
        comment: "#576C7F",
        keyword: "#7B2FBE",
        string: "#0B7A6E",
        number: "#2459C9",
        fn: "#0A6EA8",
        tag: "#117A65",
        symbol: "#A65416",
      },
    },
    dark: {
      bg: "#0A2540",
      surface: "#113254",
      border: "#1E466E",
      text: "#F6F9FC",
      muted: "#8FA6BC",
      accent: "#7A73FF",
      accentSolid: "#5D54FF",
      accentInk: "#948FFE",
      onAccent: "#FFFFFF",
      codeBg: "#113254",
      syntax: {
        fg: "#F6F9FC",
        comment: "#8CA4B8",
        keyword: "#CDA8FF",
        string: "#74E0D0",
        number: "#8CC8FF",
        fn: "#8FB6FF",
        tag: "#7DE3BF",
        symbol: "#FFC27D",
      },
    },
  },
  {
    id: "monochrome-void",
    name: "Monochrome Void",
    inspiredBy: "Vercel",
    vibe: "Stark, razor-sharp, zero-distraction focus.",
    light: {
      bg: "#FFFFFF",
      surface: "#F4F4F5",
      border: "#E4E4E7",
      text: "#09090B",
      muted: "#71717A",
      accent: "#0070F3",
      accentSolid: "#006AE5",
      accentInk: "#0165DB",
      onAccent: "#FFFFFF",
      codeBg: "#F4F4F5",
      syntax: {
        fg: "#09090B",
        comment: "#6C6C74",
        keyword: "#A21CAF",
        string: "#0B7A3E",
        number: "#0057C2",
        fn: "#6D28D9",
        tag: "#1D6F42",
        symbol: "#A15200",
      },
    },
    dark: {
      bg: "#000000",
      surface: "#111111",
      border: "#262626",
      text: "#EDEDED",
      muted: "#888888",
      accent: "#3291FF",
      accentSolid: "#006AE4",
      accentInk: "#3291FF",
      onAccent: "#FFFFFF",
      codeBg: "#111111",
      syntax: {
        fg: "#EDEDED",
        comment: "#8A8A8A",
        keyword: "#F0A6FF",
        string: "#86EFAC",
        number: "#7DB8FF",
        fn: "#C4B5FD",
        tag: "#9DF0B8",
        symbol: "#FFC66D",
      },
    },
  },
  {
    id: "emerald-strategy",
    name: "Emerald Strategy",
    inspiredBy: "BCG",
    vibe: "Classic, analytical, crisp contrast.",
    light: {
      bg: "#FFFFFF",
      surface: "#F2F6F4",
      border: "#DCE6E1",
      text: "#1F2937",
      muted: "#5C6B64",
      accent: "#005B41",
      accentSolid: "#005B41",
      accentInk: "#005B41",
      onAccent: "#FFFFFF",
      codeBg: "#F2F6F4",
      syntax: {
        fg: "#1F2937",
        comment: "#63726D",
        keyword: "#7A3E8F",
        string: "#0F6B4F",
        number: "#1D5B8F",
        fn: "#296C7A",
        tag: "#1F6E49",
        symbol: "#925B18",
      },
    },
    dark: {
      bg: "#0D1B17",
      surface: "#142923",
      border: "#224037",
      text: "#ECF3F0",
      muted: "#88A096",
      accent: "#10B981",
      accentSolid: "#0B7F58",
      accentInk: "#10B981",
      onAccent: "#FFFFFF",
      codeBg: "#142923",
      syntax: {
        fg: "#ECF3F0",
        comment: "#7F958B",
        keyword: "#D0A6F5",
        string: "#8BE0B4",
        number: "#8DC7F2",
        fn: "#8FD9D2",
        tag: "#7FE0AD",
        symbol: "#F3C27D",
      },
    },
  },
  {
    id: "rose-lumiere",
    name: "Rosé Lumière",
    inspiredBy: "Editorial Blush & Champagne",
    vibe: "Soft, romantic, airy — warm parchment, dusty rose and deep plum ink.",
    light: {
      bg: "#FCF8F8",
      surface: "#F5ECEE",
      border: "#E8D8DC",
      text: "#2E1F24",
      muted: "#7E686F",
      accent: "#C95D76",
      accentSolid: "#C0425F",
      accentInk: "#9C4A61",
      onAccent: "#FFFFFF",
      codeBg: "#F5ECEE",
      syntax: {
        fg: "#2E1F24",
        comment: "#756167",
        keyword: "#9B3F6B",
        string: "#636A38",
        number: "#9C4E5E",
        fn: "#7A4E93",
        tag: "#3B6B65",
        symbol: "#8F5429",
      },
    },
    dark: {
      bg: "#1B1416",
      surface: "#261C1F",
      border: "#3B2B30",
      text: "#F4EBEF",
      muted: "#A38B93",
      accent: "#E87A93",
      accentSolid: "#D4254D",
      accentInk: "#E87A93",
      onAccent: "#FFFFFF",
      codeBg: "#261C1F",
      syntax: {
        fg: "#F4EBEF",
        comment: "#A38B93",
        keyword: "#F0A6D0",
        string: "#C5D6A0",
        number: "#F2C18C",
        fn: "#D3B8F0",
        tag: "#8CD8C2",
        symbol: "#F5C08C",
      },
    },
  },
  {
    id: "lavender-atelier",
    name: "Lavender Atelier",
    inspiredBy: "Botanical Lilac & Pearl",
    vibe: "Poised, creative, serene — pearl tones, muted wisteria and aubergine.",
    light: {
      bg: "#FAF8FC",
      surface: "#F1ECF7",
      border: "#E1D8EB",
      text: "#241E30",
      muted: "#6E6580",
      accent: "#8A5CF5",
      accentSolid: "#7D4AF4",
      accentInk: "#6E46D4",
      onAccent: "#FFFFFF",
      codeBg: "#F1ECF7",
      syntax: {
        fg: "#241E30",
        comment: "#6E6580",
        keyword: "#7A3E9E",
        string: "#3F6A5A",
        number: "#A14A6E",
        fn: "#4E4EA8",
        tag: "#366A8A",
        symbol: "#8A5A2A",
      },
    },
    dark: {
      bg: "#16141C",
      surface: "#201D29",
      border: "#322D40",
      text: "#ECE8F4",
      muted: "#968CA8",
      accent: "#A78BFA",
      accentSolid: "#774CF7",
      accentInk: "#A78BFA",
      onAccent: "#FFFFFF",
      codeBg: "#201D29",
      syntax: {
        fg: "#ECE8F4",
        comment: "#968CA8",
        keyword: "#CFA6FF",
        string: "#9CD8B8",
        number: "#F0A6C8",
        fn: "#A7B4FF",
        tag: "#8FD3E8",
        symbol: "#F0BF8A",
      },
    },
  },
];

const KNOWN_PRESET_IDS = new Set<string>([
  "flow",
  ...FLOW_THEME_PRESETS.map((preset) => preset.id),
]);

/** Every selectable `flow.themePreset` value, in display order. */
export const FLOW_THEME_PRESET_IDS: readonly FlowThemePresetId[] = [
  "flow",
  ...FLOW_THEME_PRESETS.map((preset) => preset.id),
];

/** Flow plus every curated theme, in display order, for visual pickers. */
export const FLOW_THEME_PICKER_OPTIONS: readonly FlowThemePickerOption[] = [
  { id: "flow", name: "Flow", ...FLOW_DEFAULT_PREVIEW },
  ...FLOW_THEME_PRESETS.map((preset) => ({
    id: preset.id,
    name: preset.name,
    light: preset.light,
    dark: preset.dark,
  })),
];

export function isFlowThemePreset(value: unknown): value is FlowThemePresetId {
  return typeof value === "string" && KNOWN_PRESET_IDS.has(value);
}

/** Narrows unknown input; anything unrecognised falls back to `"flow"`. */
export function toFlowThemePreset(value: unknown): FlowThemePresetId {
  return isFlowThemePreset(value) ? value : "flow";
}
