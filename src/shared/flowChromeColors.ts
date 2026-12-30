/**
 * Flow's default light/dark chrome colours for host-built HTML surfaces that
 * do not load the webview stylesheet (the OpenFlowKit canvas top bar).
 * Values mirror themes/flow-light.css and themes/flow-dark.css; update both
 * when those tokens change.
 */
export interface FlowChromeColors {
  primaryBg: string;
  primaryHover: string;
  primaryFg: string;
  secondaryBg: string;
  secondaryHover: string;
  secondaryFg: string;
  secondaryBorder: string;
  focus: string;
}

export const FLOW_CHROME_COLORS: Readonly<
  Record<"light" | "dark", FlowChromeColors>
> = {
  light: {
    primaryBg: "#155DFF",
    primaryHover: "#0042E0",
    primaryFg: "#FFFFFF",
    secondaryBg: "#EFEFED",
    secondaryHover: "#EBEBEA",
    secondaryFg: "#37352F",
    secondaryBorder: "#EBEBEA",
    focus: "#155DFF",
  },
  dark: {
    primaryBg: "#155DFF",
    primaryHover: "#1F64FD",
    primaryFg: "#FFFFFF",
    secondaryBg: "#2D2B27",
    secondaryHover: "#34322D",
    secondaryFg: "#E6E1D8",
    secondaryBorder: "#34322D",
    focus: "#78A4FF",
  },
};
