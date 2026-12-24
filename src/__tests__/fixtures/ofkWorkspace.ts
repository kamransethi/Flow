/**
 * Spec 168 fixture: a workspace with OFK fences and linked .ofk files, plus
 * its graph.json. Comments give the 1-based file lines the tests rely on.
 */
import type { GraphSnapshot } from "../../core/graph";

export const GOOD_FLOW = "%% ofk 1\nflowchart right\n  A -> B : go\n";
/** Line 4 is an arrow with no endpoints: engine error W101. */
export const BAD_FLOW = "%% ofk 1\nflowchart right\n  A -> B\n  B ->\n";

export const OFK_NOTES: Record<string, string> = {
  "arch.md": [
    "# Arch", // 1
    "", // 2
    "```ofk", // 3
    GOOD_FLOW.trimEnd(), // 4-6
    "```", // 7
    "", // 8
    '```ofk view="Services: Shop"', // 9
    "%% ofk 1", // 10
    "flowchart right", // 11
    "  A -> B", // 12
    "  B ->", // 13  <- error
    "```", // 14
    "", // 15
    "See [Model](diagrams/model.ofk).", // 16
    "",
  ].join("\n"),
  "other.md": "# Other\n\n[x](../../outside.ofk)\n",
  "diagrams/model.ofk": BAD_FLOW,
  "diagrams/unlinked.ofk": BAD_FLOW,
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

export function OFK_GRAPH(ws: string): GraphSnapshot {
  return {
    meta: {
      version: 8,
      generator: "test",
      workspace: ws,
      generated: "2026-11-14T00:00:00Z",
      documentCount: 2,
      linkCount: 2,
      brokenLinkCount: 0,
      tagCount: 0,
      orphanCount: 0,
    },
    documents: {
      "arch.md": doc("Arch", [fileLink("diagrams/model.ofk", 16)]),
      "other.md": doc("Other", [fileLink("../../outside.ofk", 3)]),
    },
    tagIndex: {},
    orphans: [],
    brokenLinks: [],
  };
}
