import {
  graphIssues,
  graphNodeDetails,
} from "../../../webview/graph-panel/graphDetails";
import type { GraphContractPayload } from "../../../shared/messageTypes";

const payload: GraphContractPayload = {
  reason: "panel_opened",
  activeUri: null,
  emptyState: null,
  graph: {
    nodes: [
      {
        nodeId: "/ws::docs/a.md",
        title: "Alpha",
        kind: "resolved",
        isActive: false,
        uri: "file:///ws/docs/a.md",
        workspacePath: "/ws",
        relativePath: "docs/a.md",
        properties: { status: "draft" },
        tags: [{ label: "project" }],
      },
      {
        nodeId: "/ws::docs/b.md",
        title: "Beta",
        kind: "resolved",
        isActive: false,
        uri: "file:///ws/docs/b.md",
        workspacePath: "/ws",
        relativePath: "docs/b.md",
      },
      {
        nodeId: "/ws::orphan.md",
        title: "Orphan",
        kind: "resolved",
        isActive: false,
        uri: "file:///ws/orphan.md",
        workspacePath: "/ws",
        relativePath: "orphan.md",
      },
      {
        nodeId: "/ws::missing:note:q3-plan",
        title: "q3-plan",
        kind: "unresolved",
        isActive: false,
        workspacePath: "/ws",
        isMissing: true,
        occurrences: [
          {
            sourcePath: "docs/a.md",
            lineNumber: 3,
            rawTarget: "q3-plan",
            context: "See [[q3-plan]]",
          },
        ],
      },
    ],
    edges: [
      {
        edgeId: "/ws::docs/a.md->/ws::docs/b.md",
        sourceNodeId: "/ws::docs/a.md",
        targetNodeId: "/ws::docs/b.md",
        isResolved: true,
        linkType: "wikilink",
        lineNumber: 4,
        context: "Links to [[Beta]]",
      },
      {
        edgeId: "/ws::docs/a.md->/ws::missing:note:q3-plan",
        sourceNodeId: "/ws::docs/a.md",
        targetNodeId: "/ws::missing:note:q3-plan",
        isResolved: false,
        linkType: "wikilink",
        lineNumber: 3,
        context: "See [[q3-plan]]",
      },
    ],
  },
};

describe("graphNodeDetails", () => {
  it("collects folder, tags, properties, counts and exact links", () => {
    const details = graphNodeDetails(payload, "/ws::docs/a.md");
    expect(details).toMatchObject({
      title: "Alpha",
      folder: "docs",
      relativePath: "docs/a.md",
      workspacePath: "/ws",
      tags: ["project"],
      properties: [{ key: "status", value: "draft" }],
    });
    expect(details?.outbound).toHaveLength(2);
    expect(details?.outbound[0]).toMatchObject({
      direction: "outbound",
      otherTitle: "Beta",
      lineNumber: 4,
      context: "Links to [[Beta]]",
    });
    expect(details?.inbound).toEqual([]);
    const beta = graphNodeDetails(payload, "/ws::docs/b.md");
    expect(beta?.inbound).toHaveLength(1);
    expect(beta?.inbound[0]).toMatchObject({
      direction: "inbound",
      sourcePath: "docs/a.md",
      otherTitle: "Alpha",
    });
  });

  it("describes missing nodes with occurrences and create target", () => {
    const details = graphNodeDetails(payload, "/ws::missing:note:q3-plan");
    expect(details).toMatchObject({
      isMissing: true,
      label: "q3-plan (missing)",
      creatableTarget: "q3-plan",
      occurrences: [
        expect.objectContaining({ sourcePath: "docs/a.md", lineNumber: 3 }),
      ],
    });
    expect(details?.inbound).toHaveLength(1);
  });

  it("returns null for unknown nodes", () => {
    expect(graphNodeDetails(payload, "nope")).toBeNull();
  });
});

describe("graphIssues", () => {
  it("lists broken links and orphan notes with source details", () => {
    const issues = graphIssues(payload);
    expect(issues.map((i) => [i.kind, i.sourcePath, i.targetTitle])).toEqual([
      ["broken", "docs/a.md", "q3-plan"],
      ["orphan", "orphan.md", "Orphan"],
    ]);
    expect(issues[0]).toMatchObject({
      lineNumber: 3,
      canCreate: true,
      context: "See [[q3-plan]]",
      workspacePath: "/ws",
    });
  });

  it("keeps placeholder targets separate from broken links", () => {
    const withPlaceholder: GraphContractPayload = {
      ...payload,
      graph: {
        ...payload.graph,
        nodes: payload.graph.nodes.map((n) =>
          n.isMissing ? { ...n, title: "tbd", isPlaceholder: true } : n,
        ),
      },
    };
    expect(graphIssues(withPlaceholder)[0].kind).toBe("placeholder");
  });
});
