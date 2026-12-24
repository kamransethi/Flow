import type { NodeInfo, GroupRule } from "../protocol";
import type { GraphPalette } from "./palette";

export interface GraphModelNode extends NodeInfo {
  neighbors: string[];
  links: GraphModelLink[];
}

export interface GraphModelLink {
  source: string | GraphModelNode;
  target: string | GraphModelNode;
  /** False for a link to a missing note (spec 130); absent for tag links. */
  isResolved?: boolean;
}

export const GraphModelLink = {
  getNodeId(endpoint: GraphModelLink["source"]): string {
    return typeof endpoint === "object" ? endpoint.id : endpoint;
  },

  getKey(link: GraphModelLink): string {
    return `${GraphModelLink.getNodeId(link.source)}->${GraphModelLink.getNodeId(link.target)}`;
  },
};

export interface GraphModel {
  nodeInfo: Record<string, GraphModelNode>;
  links: GraphModelLink[];
}

export interface ResolvedStyle {
  background: string;
  fontSize: number;
  fontFamily: string;
  lineColor: string;
  labelColor?: string;
  lineWidth: number;
  particleWidth: number;
  highlightedForeground: string;
  node: {
    note: string;
    placeholder: string;
    tag: string;
    [key: string]: string;
  };
  colorMode: "none" | "directory" | "type";
  groups: GroupRule[];
  /** The `--graph-*` categorical palette; derived from `node` when absent. */
  palette?: GraphPalette;
  /** Folder key -> colour for "Color by: Folder" (see assignDirectoryColors). */
  directoryColors?: Map<string, string>;
}

export type NodeState = "regular" | "highlighted" | "lessened";
export type LinkState = "regular" | "highlighted" | "lessened";

export interface GraphStates {
  nodeStates: Map<string, NodeState>;
  /** Keyed by "sourceId->targetId" for identity-safe lookup across copied link objects. */
  linkStates: Map<string, LinkState>;
}

export interface Forces {
  collide: number;
  repel: number;
  link: number;
  velocityDecay: number;
}

export type LinkAnimation = "forward" | "off" | "reverse";

export type ViewMode = "2d" | "3d";

export type GraphScope = "full" | { depth: number };

export type Labels = "always" | { fade: number };

export interface Selection {
  neighborDepth: number;
  centerOnSelect: boolean;
  zoomOnSelect: boolean;
}
