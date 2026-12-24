import { describe, expect, it } from "@jest/globals";
import { buildScopedGraphPayload } from "../../../features/flow/graphProjection";
import { createProjectionContext } from "./graphTestUtils";

describe("graph scope projection", () => {
  it("includes only open-workspace contexts in the payload", () => {
    const wsA = "/vault/a";
    const wsB = "/vault/b";

    const payload = buildScopedGraphPayload(
      [
        createProjectionContext(wsA, [{ path: "a.md", title: "A" }], {
          "a.md": [{ targetTitle: "B", targetPath: null }],
        }),
        createProjectionContext(wsB, [{ path: "b.md", title: "B" }], { b: [] }),
      ],
      [wsA],
      "scope_changed",
    );

    expect(payload.graph.nodes.some((n) => n.workspacePath === wsA)).toBe(true);
    expect(payload.graph.nodes.some((n) => n.workspacePath === wsB)).toBe(
      false,
    );
  });

  it("drops malformed unresolved placeholders and keeps intentional unresolved nodes", () => {
    const ws = "/vault/a";
    const payload = buildScopedGraphPayload(
      [
        createProjectionContext(ws, [{ path: "root.md", title: "Root" }], {
          "root.md": [
            { targetTitle: "intended-missing", targetPath: null },
            { targetTitle: "\\\\", targetPath: null },
          ],
        }),
      ],
      [ws],
      "index_changed",
    );

    expect(
      payload.graph.nodes.some(
        (n) => n.kind === "unresolved" && n.title === "intended-missing",
      ),
    ).toBe(true);
    expect(
      payload.graph.nodes.some(
        (n) => n.kind === "unresolved" && n.title.length === 0,
      ),
    ).toBe(false);
  });

  it("includes tags on resolved note nodes from projection db", () => {
    const ws = "/vault/a";
    const payload = buildScopedGraphPayload(
      [
        createProjectionContext(
          ws,
          [{ path: "note.md", title: "Note" }],
          { "note.md": [] },
          { "note.md": ["alpha", "beta"] },
        ),
      ],
      [ws],
      "index_changed",
    );

    const note = payload.graph.nodes.find((n) => n.nodeId.endsWith("note.md"));
    expect(note?.tags).toEqual([{ label: "alpha" }, { label: "beta" }]);
  });

  it("returns empty-state when no resolved note nodes are in scope", () => {
    const ws = "/vault/a";
    const payload = buildScopedGraphPayload([], [ws], "panel_opened");

    expect(payload.graph.nodes).toHaveLength(0);
    expect(payload.emptyState?.title).toBe("No notes in scope");
  });

  it("creates a missing node for a broken link instead of recoloring the whole document", () => {
    const ws = "/vault/link-guardian-fixture-does-not-exist";
    const payload = buildScopedGraphPayload(
      [
        createProjectionContext(
          ws,
          [
            { path: "a.md", title: "A" },
            { path: "b.md", title: "B" },
          ],
          { "a.md": [], "b.md": [] },
          undefined,
          [
            {
              sourcePath: "a.md",
              rawTarget: "missing.pdf",
              lineNumber: 1,
              context: "",
            },
          ],
        ),
      ],
      [ws],
      "index_changed",
    );

    const nodeA = payload.graph.nodes.find((n) => n.nodeId.endsWith("::a.md"));
    const nodeB = payload.graph.nodes.find((n) => n.nodeId.endsWith("::b.md"));
    // The document nodes themselves are never flagged/recolored.
    expect(nodeA?.isMissing).toBeUndefined();
    expect(nodeB?.isMissing).toBeUndefined();

    const brokenNode = payload.graph.nodes.find((n) => n.isMissing);
    expect(brokenNode).toBeDefined();
    expect(brokenNode?.title).toBe("missing.pdf");
    expect(brokenNode?.nodeId).toBe(`${ws}::missing:file:missing.pdf`);

    const brokenEdge = payload.graph.edges.find(
      (e) => e.targetNodeId === brokenNode?.nodeId,
    );
    expect(brokenEdge?.sourceNodeId).toBe(`${ws}::a.md`);
    expect(brokenEdge?.isResolved).toBe(false);
  });

  it("does not create a missing node when the outgoing markdown link resolves to a real file on disk", () => {
    const ws = __dirname;
    const payload = buildScopedGraphPayload(
      [
        createProjectionContext(
          ws,
          [{ path: "graphScopeProjection.test.ts", title: "T" }],
          { "graphScopeProjection.test.ts": [] },
          undefined,
          [
            {
              sourcePath: "graphScopeProjection.test.ts",
              rawTarget: "graphTestUtils.ts",
              lineNumber: 1,
              context: "",
            },
          ],
        ),
      ],
      [ws],
      "index_changed",
    );

    expect(payload.graph.nodes.some((n) => n.isMissing)).toBe(false);
  });

  it("carries node path, properties and link details for the UI", () => {
    const ws = "/vault/a";
    const payload = buildScopedGraphPayload(
      [
        createProjectionContext(
          ws,
          [
            { path: "docs/a.md", title: "A" },
            { path: "docs/b.md", title: "B" },
          ],
          {
            "docs/a.md": [
              {
                targetTitle: "B",
                targetPath: "docs/b.md",
                rawTarget: "./b.md",
                linkType: "markdown",
                lineNumber: 4,
                context: "See [B](./b.md) for details",
              },
            ],
            "docs/b.md": [],
          },
          undefined,
          undefined,
          { "docs/a.md": [{ key: "status", value: "draft" }] },
        ),
      ],
      [ws],
      "index_changed",
    );

    const a = payload.graph.nodes.find((n) => n.nodeId === `${ws}::docs/a.md`);
    expect(a?.relativePath).toBe("docs/a.md");
    expect(a?.properties).toEqual({ status: "draft" });
    expect(payload.graph.edges).toEqual([
      expect.objectContaining({
        sourceNodeId: `${ws}::docs/a.md`,
        targetNodeId: `${ws}::docs/b.md`,
        isResolved: true,
        linkType: "markdown",
        lineNumber: 4,
        context: "See [B](./b.md) for details",
        rawTarget: "./b.md",
      }),
    ]);
  });

  it("marks placeholder targets and keeps broken-link details", () => {
    const ws = "/vault/link-guardian-fixture-does-not-exist";
    const payload = buildScopedGraphPayload(
      [
        createProjectionContext(
          ws,
          [{ path: "a.md", title: "A" }],
          { "a.md": [] },
          undefined,
          [
            {
              sourcePath: "a.md",
              rawTarget: "tbd",
              lineNumber: 2,
              context: "[[tbd]]",
            },
            {
              sourcePath: "a.md",
              rawTarget: "missing.pdf",
              lineNumber: 7,
              context: "See missing.pdf",
            },
          ],
        ),
      ],
      [ws],
      "index_changed",
    );

    const tbd = payload.graph.nodes.find((n) => n.title === "tbd");
    expect(tbd?.isPlaceholder).toBe(true);
    const missing = payload.graph.nodes.find((n) => n.title === "missing.pdf");
    expect(missing?.isPlaceholder).toBeUndefined();
    expect(missing?.occurrences?.[0]).toMatchObject({
      sourcePath: "a.md",
      lineNumber: 7,
      context: "See missing.pdf",
      linkType: "markdown",
    });
    const tbdEdge = payload.graph.edges.find(
      (e) => e.targetNodeId === tbd?.nodeId,
    );
    expect(tbdEdge).toMatchObject({
      linkType: "markdown",
      lineNumber: 2,
      context: "[[tbd]]",
    });
  });

  it("flags an unresolved wikilink as a missing note with its occurrence", () => {
    const ws = "/vault/a";
    const payload = buildScopedGraphPayload(
      [
        createProjectionContext(ws, [{ path: "root.md", title: "Root" }], {
          "root.md": [{ targetTitle: "intended-missing", targetPath: null }],
        }),
      ],
      [ws],
      "index_changed",
    );

    const placeholder = payload.graph.nodes.find(
      (n) => n.kind === "unresolved",
    );
    expect(placeholder?.isMissing).toBe(true);
    expect(placeholder?.occurrences).toEqual([
      {
        sourcePath: "root.md",
        lineNumber: 0,
        rawTarget: "intended-missing",
        linkType: "wikilink",
        reason: "unresolved-wikilink",
      },
    ]);
  });
});
