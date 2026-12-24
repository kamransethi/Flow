/**
 * Shared type-aware node sizing (spec 184): notes/documents are clearly the
 * largest in both 2D and 3D; tags, missing notes, attachments/images and
 * folder nodes use the smaller hierarchy.
 */
import {
  NODE_TYPE_SIZE_SCALE,
  nodeTypeSizeScale,
} from "../../../webview/graph-panel/foam/lib/graph-node-size";
import {
  buildGraph2DData,
  graph2DNodeRadius,
} from "../../../webview/graph-panel/foam/lib/graph-2d-data";
import { computeGraph3DLayout } from "../../../webview/graph-panel/foam/lib/graph-3d-layout";
import type {
  GraphModelLink,
  GraphModelNode,
} from "../../../webview/graph-panel/foam/lib/types";
import type { VisibleGraph } from "../../../webview/graph-panel/foam/lib/graph-view-model";

function node(
  id: string,
  type: string,
  extra: Partial<GraphModelNode> = {},
): GraphModelNode {
  return {
    id,
    type,
    title: id,
    properties: {},
    tags: [],
    neighbors: [],
    links: [],
    ...extra,
  };
}

function visible(
  nodes: GraphModelNode[],
  links: GraphModelLink[] = [],
): VisibleGraph {
  const nodeInfo: Record<string, GraphModelNode> = {};
  for (const n of nodes) nodeInfo[n.id] = n;
  const idOf = (e: GraphModelLink["source"]): string =>
    typeof e === "object" ? e.id : e;
  for (const link of links) {
    const a = nodeInfo[idOf(link.source)];
    const b = nodeInfo[idOf(link.target)];
    if (!a || !b) continue;
    if (!a.neighbors.includes(b.id)) a.neighbors.push(b.id);
    if (!b.neighbors.includes(a.id)) b.neighbors.push(a.id);
    a.links.push(link);
    b.links.push(link);
  }
  return { nodeInfo, nodes: nodes.map((n) => ({ id: n.id })), links };
}

describe("graph node type sizing", () => {
  it("keeps notes clearly largest in the shared hierarchy", () => {
    expect(NODE_TYPE_SIZE_SCALE.note).toBeGreaterThan(
      NODE_TYPE_SIZE_SCALE.folder,
    );
    expect(NODE_TYPE_SIZE_SCALE.folder).toBeGreaterThan(
      NODE_TYPE_SIZE_SCALE.tag,
    );
    expect(nodeTypeSizeScale(node("a.md", "note"))).toBeGreaterThan(
      nodeTypeSizeScale(node("a.pdf", "attachment")),
    );
    expect(nodeTypeSizeScale(node("a.png", "image"))).toBeLessThanOrEqual(
      nodeTypeSizeScale(node("a.pdf", "attachment")),
    );
    expect(
      nodeTypeSizeScale(
        node("missing:note", "placeholder", {
          properties: { isMissing: true },
        }),
      ),
    ).toBeLessThan(nodeTypeSizeScale(node("a.md", "note")));
    expect(nodeTypeSizeScale(node("docs", "folder"))).toBeGreaterThan(
      nodeTypeSizeScale(node("tag", "tag")),
    );
  });

  it("applies the hierarchy to 2D radii for the same degree", () => {
    const nodes = [
      node("/ws::docs/a.md", "note"),
      node("/ws::docs/asset.pdf", "attachment"),
      node("design", "tag"),
      node("docs", "folder"),
      node("/ws::missing:note:q3", "placeholder", {
        properties: { isMissing: true },
      }),
    ];
    const data = buildGraph2DData(visible(nodes), { nodeSizeMultiplier: 2 });
    const radius = (id: string): number => data.byId.get(id)?.radius ?? 0;
    expect(radius("/ws::docs/a.md")).toBeGreaterThan(
      radius("/ws::docs/asset.pdf"),
    );
    expect(radius("/ws::docs/a.md")).toBeGreaterThan(radius("design"));
    expect(radius("/ws::docs/a.md")).toBeGreaterThan(radius("docs"));
    expect(radius("/ws::docs/a.md")).toBeGreaterThan(
      radius("/ws::missing:note:q3"),
    );
    expect(radius("/ws::docs/a.md")).toBeCloseTo(
      graph2DNodeRadius(0, 2, NODE_TYPE_SIZE_SCALE.note),
    );
  });

  it("applies the hierarchy to 3D layout radii", () => {
    const note = node("/ws::docs/a.md", "note");
    const tag = node("design", "tag");
    const attachment = node("/ws::docs/asset.pdf", "attachment");
    const missing = node("/ws::missing:note:q3", "placeholder", {
      properties: { isMissing: true },
    });
    const folder = node("folder:/ws::docs", "folder");
    const links: GraphModelLink[] = [
      { source: note.id, target: tag.id },
      { source: note.id, target: attachment.id },
      { source: note.id, target: missing.id },
      { source: note.id, target: folder.id },
    ];
    const layout = computeGraph3DLayout(
      visible([note, tag, attachment, missing, folder], links),
    );
    const radius = (id: string): number => {
      const index = layout.byId.get(id);
      return index === undefined ? 0 : layout.nodes[index].radius;
    };
    expect(radius(note.id)).toBeGreaterThan(radius(tag.id));
    expect(radius(note.id)).toBeGreaterThan(radius(attachment.id));
    expect(radius(note.id)).toBeGreaterThan(radius(missing.id));
    expect(radius(note.id)).toBeGreaterThan(radius(folder.id));
  });
});
