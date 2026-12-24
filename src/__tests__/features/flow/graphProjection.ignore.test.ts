/** @jest-environment node */
import { buildScopedGraphPayload } from "../../../features/flow/graphProjection";
import { createProjectionContext } from "./graphTestUtils";

jest.mock("../../../features/flow/linkGuardian/linkIgnore", () => ({
  isLinkIgnored: (relPath: string) => relPath.startsWith("site/"),
}));

describe("graph projection with the Link Guardian ignore list (spec 155)", () => {
  it("adds no broken-link marker for an ignored source and keeps the others", () => {
    const ws = "/vault/none-such";
    const link = (sourcePath: string) => ({
      sourcePath,
      rawTarget: "./missing-note.md",
      lineNumber: 3,
      context: "",
    });
    const outgoing = {
      targetTitle: "missing-note",
      targetPath: null,
      rawTarget: "./missing-note.md",
      linkType: "markdown" as const,
      lineNumber: 3,
    };
    const payload = buildScopedGraphPayload(
      [
        createProjectionContext(
          ws,
          [
            { path: "site/a.md", title: "A" },
            { path: "notes/b.md", title: "B" },
          ],
          { "site/a.md": [outgoing], "notes/b.md": [outgoing] },
          undefined,
          [link("site/a.md"), link("notes/b.md")],
        ),
      ],
      [ws],
      "index_changed",
    );

    const missing = payload.graph.nodes.filter((n) => n.isMissing);
    expect(missing).toHaveLength(1);
    expect(missing[0].occurrences?.map((o) => o.sourcePath)).toEqual([
      "notes/b.md",
    ]);
  });
});
