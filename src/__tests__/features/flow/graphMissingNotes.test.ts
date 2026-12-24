/**
 * Spec 130: unresolved wikilinks and broken Markdown links become ONE
 * "Missing note" node per normalised target, with every occurrence kept.
 */
import { describe, expect, it } from "@jest/globals";
import { buildScopedGraphPayload } from "../../../features/flow/graphProjection";
import { createProjectionContext } from "./graphTestUtils";

// A workspace path that does not exist, so every markdown link is broken.
const ws = "/vault/spec-130-fixture-does-not-exist";

function project() {
  return buildScopedGraphPayload(
    [
      createProjectionContext(
        ws,
        [
          { path: "a.md", title: "A" },
          { path: "docs/b.md", title: "B" },
        ],
        {
          "a.md": [
            {
              targetTitle: "q3-plan",
              targetPath: null,
              rawTarget: "q3-plan",
              linkType: "wikilink",
              lineNumber: 4,
            },
            // Same target, different case: still the same missing note.
            {
              targetTitle: "Q3-Plan",
              targetPath: null,
              rawTarget: "Q3-Plan",
              linkType: "wikilink",
              lineNumber: 9,
            },
            // The broken markdown link also arrives as an unresolved
            // outgoing link; it must not add a second node.
            {
              targetTitle: "q3-plan.md",
              targetPath: null,
              rawTarget: "./q3-plan.md",
              linkType: "markdown",
              lineNumber: 12,
            },
          ],
          "docs/b.md": [
            {
              targetTitle: "a.md",
              targetPath: "a.md",
              rawTarget: "../a.md",
              linkType: "markdown",
              lineNumber: 1,
            },
          ],
        },
        undefined,
        [
          {
            sourcePath: "a.md",
            rawTarget: "./q3-plan.md",
            lineNumber: 12,
            context: "",
          },
          {
            sourcePath: "docs/b.md",
            rawTarget: "../q3-plan.md#goals",
            lineNumber: 7,
            context: "",
          },
          {
            sourcePath: "docs/b.md",
            rawTarget: "./img/old.png",
            lineNumber: 3,
            context: "",
          },
        ],
      ),
    ],
    [ws],
    "index_changed",
  );
}

describe("graph projection: missing notes (spec 130)", () => {
  it("merges wikilinks and broken markdown links into one node per target", () => {
    const payload = project();
    const missing = payload.graph.nodes.filter((n) => n.isMissing);
    expect(missing.map((n) => n.title).sort()).toEqual(["old.png", "q3-plan"]);

    const plan = missing.find((n) => n.title === "q3-plan");
    expect(plan?.nodeId).toBe(`${ws}::missing:note:q3-plan`);
    expect(plan?.kind).toBe("unresolved");
    expect(plan?.occurrences).toEqual([
      {
        sourcePath: "a.md",
        lineNumber: 4,
        rawTarget: "q3-plan",
        linkType: "wikilink",
        reason: "unresolved-wikilink",
      },
      {
        sourcePath: "a.md",
        lineNumber: 9,
        rawTarget: "Q3-Plan",
        linkType: "wikilink",
        reason: "unresolved-wikilink",
      },
      {
        sourcePath: "a.md",
        lineNumber: 12,
        rawTarget: "./q3-plan.md",
        linkType: "markdown",
        reason: "missing-file",
      },
      {
        sourcePath: "docs/b.md",
        lineNumber: 7,
        rawTarget: "../q3-plan.md#goals",
        linkType: "markdown",
        reason: "missing-file",
      },
    ]);
  });

  it("keeps a missing file (not a note) keyed by its path", () => {
    const payload = project();
    const img = payload.graph.nodes.find((n) => n.title === "old.png");
    expect(img?.nodeId).toBe(`${ws}::missing:file:docs/img/old.png`);
    expect(img?.occurrences).toEqual([
      {
        sourcePath: "docs/b.md",
        lineNumber: 3,
        rawTarget: "./img/old.png",
        linkType: "markdown",
        reason: "missing-file",
      },
    ]);
  });

  it("draws one unresolved edge per linking note, never a duplicate", () => {
    const payload = project();
    const planId = `${ws}::missing:note:q3-plan`;
    const edges = payload.graph.edges.filter((e) => e.targetNodeId === planId);
    expect(edges.map((e) => e.sourceNodeId).sort()).toEqual([
      `${ws}::a.md`,
      `${ws}::docs/b.md`,
    ]);
    expect(edges.every((e) => e.isResolved === false)).toBe(true);
    const ids = payload.graph.edges.map((e) => e.edgeId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("no longer emits per-occurrence broken-link or placeholder nodes", () => {
    const payload = project();
    expect(
      payload.graph.nodes.some(
        (n) =>
          n.nodeId.includes("::broken-link:") ||
          n.nodeId.includes("::placeholder:"),
      ),
    ).toBe(false);
  });

  it("keeps an unresolved wikilink to an image or attachment as an asset, not missing", () => {
    const payload = buildScopedGraphPayload(
      [
        createProjectionContext(ws, [{ path: "a.md", title: "A" }], {
          "a.md": [{ targetTitle: "diagram.png", targetPath: null }],
        }),
      ],
      [ws],
      "index_changed",
    );
    const asset = payload.graph.nodes.find((n) => n.title === "diagram.png");
    expect(asset).toBeDefined();
    expect(asset?.isMissing).toBeUndefined();
  });
});
