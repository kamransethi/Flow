/**
 * Spec 166 fixture: a workspace with Mermaid fences, drawing fences and
 * linked .excalidraw files, plus the graph.json the indexer would write for
 * it. Line numbers in the comments are 1-based file lines the tests rely on.
 */
import type { GraphSnapshot } from "../../core/graph";

const PREVIEW =
  '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><text>preview</text></svg>';

/** Two labelled boxes joined by a labelled arrow: Login → Dashboard (on success). */
export function LOGIN_SCENE(withPreview: boolean): string {
  return JSON.stringify({
    type: "excalidraw",
    elements: [
      { id: "login", type: "rectangle", x: 0, y: 0, width: 100, height: 50 },
      {
        id: "lt",
        type: "text",
        x: 10,
        y: 10,
        text: "Login",
        containerId: "login",
      },
      { id: "dash", type: "rectangle", x: 200, y: 0, width: 100, height: 50 },
      {
        id: "dt",
        type: "text",
        x: 210,
        y: 10,
        text: "Dashboard",
        containerId: "dash",
      },
      {
        id: "a1",
        type: "arrow",
        x: 100,
        y: 25,
        points: [
          [0, 0],
          [100, 0],
        ],
        startBinding: { elementId: "login" },
        endBinding: { elementId: "dash" },
      },
      {
        id: "at",
        type: "text",
        x: 120,
        y: 5,
        text: "on success",
        containerId: "a1",
      },
      { id: "note", type: "text", x: 0, y: 100, text: "Draft" },
      {
        id: "old",
        type: "rectangle",
        x: 0,
        y: 0,
        width: 1,
        height: 1,
        isDeleted: true,
      },
    ],
    files: {},
    ...(withPreview ? { __svgPreview: PREVIEW } : {}),
  });
}

export const DIAGRAM_NOTES: Record<string, string> = {
  "plan.md": [
    "---", // 1
    "title: Plan", // 2
    "tags: [plan]", // 3
    "owner: me", // 4
    "---", // 5
    "# Plan", // 6
    "", // 7
    "```mermaid", // 8
    "flowchart TD", // 9
    "  A-->B", // 10
    "```", // 11
    "", // 12
    "```mermaid", // 13
    "flowchart TD", // 14
    "  A-->B", // 15
    "  B-->", // 16
    "```", // 17
    "", // 18
    "See [Flow](diagrams/flow.excalidraw).", // 19
    "", // 20
    "```drawing", // 21
    '{"elements":[{"id":"t","type":"text","containerId":"gone"}]}', // 22
    "```", // 23
    "",
  ].join("\n"),
  "boxes.md": [
    "# Boxes",
    "",
    "```drawing",
    '{"elements":[{"id":"r","type":"rectangle","x":0,"y":0,"width":10,"height":10}]}',
    "```",
    "",
    "```drawing",
    LOGIN_SCENE(false),
    "```",
    "",
    "[Login](diagrams/ok.excalidraw)",
    "",
  ].join("\n"),
  "outside.md": "# Outside\n\n[x](../../outside.excalidraw)\n",
  "diagrams/flow.excalidraw": '{ "elements": [ , ] }',
  "diagrams/ok.excalidraw": LOGIN_SCENE(true),
  "diagrams/raw.excalidraw": LOGIN_SCENE(false),
};

const doc = (
  title: string,
  outgoing: GraphSnapshot["documents"][string]["outgoing"] = [],
): GraphSnapshot["documents"][string] => ({
  title,
  hash: title,
  indexed: "2026-11-14T00:00:00Z",
  tags: [],
  properties: {},
  outgoing,
  incoming: [],
});

const fileLink = (target: string, line: number) => ({
  to: null,
  target,
  rawTarget: target,
  linkType: "markdown" as const,
  text: target,
  line,
});

export function DIAGRAM_GRAPH(ws: string): GraphSnapshot {
  return {
    meta: {
      version: 8,
      generator: "test",
      workspace: ws,
      generated: "2026-11-14T00:00:00Z",
      documentCount: 3,
      linkCount: 3,
      brokenLinkCount: 0,
      tagCount: 0,
      orphanCount: 0,
    },
    documents: {
      "plan.md": doc("Plan", [fileLink("diagrams/flow.excalidraw", 19)]),
      "boxes.md": doc("Boxes", [fileLink("diagrams/ok.excalidraw", 11)]),
      "outside.md": doc("Outside", [fileLink("../../outside.excalidraw", 3)]),
    },
    tagIndex: {},
    orphans: [],
    brokenLinks: [],
  };
}
