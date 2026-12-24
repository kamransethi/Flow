/**
 * The one place the product's visible names and workspace folder are defined.
 * Host, webviews and the MCP server all import from here (ADR 0015).
 */

export const PRODUCT = {
  /** About, Marketplace, walkthrough. */
  name: "Flow",
  /** Sidebar, status bar, panel titles. */
  shortName: "Flow",
  /** Prefix of command titles: "Flow: Open graph". */
  commandCategory: "Flow",
  /** The single shared output channel. */
  outputChannel: "Flow",
  /** Workspace folder holding the knowledge graph and per-workspace state. */
  workspaceDir: ".flow",
} as const;

export type SubChannel = "Plugins";

/** Name of a dedicated output channel, e.g. "Flow: Plugins". */
export function subChannelName(sub: SubChannel): string {
  return `${PRODUCT.outputChannel}: ${sub}`;
}
