/**
 * Flow's default light/dark chrome colours for host-built HTML surfaces that
 * do not load the webview stylesheet (the OpenFlowKit canvas top bar).
 * Values mirror themes/flow-light.css and themes/flow-dark.css; update both
 * when those tokens change.
 */
import colors from "./flowChromeColors.json";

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
> = colors;
