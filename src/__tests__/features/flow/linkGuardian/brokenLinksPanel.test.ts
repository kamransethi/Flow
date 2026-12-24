/**
 * Tests for brokenLinksPanel.ts — computeLinkHealthCounts, the status bar's
 * counts. They come from the shared link-health definition (linkHealth.ts,
 * tested in linkHealth.test.ts) so the status bar and the AI tools agree.
 */
import { computeLinkHealthCounts } from "../../../../features/flow/linkGuardian/brokenLinksPanel";
import type { GraphDatabase } from "../../../../core/graph/database";

describe("computeLinkHealthCounts", () => {
  it("counts the shared report's broken and ambiguous links", () => {
    const db = {
      getLinkHealth: () => ({
        broken: [
          {
            from: "a.md",
            target: "x",
            line: 1,
            text: "",
            linkType: "wikilink",
            reason: "unresolved-wikilink",
          },
        ],
        ambiguous: [
          { from: "a.md", target: "r", line: 2, text: "", candidates: [] },
          { from: "b.md", target: "r", line: 3, text: "", candidates: [] },
        ],
      }),
    } as unknown as GraphDatabase;
    expect(computeLinkHealthCounts(db)).toEqual({ broken: 1, ambiguous: 2 });
  });

  it("leaves legacy-slug entries out of the broken count", () => {
    const db = {
      getLinkHealth: () => ({
        broken: [
          {
            from: "a.md",
            target: "b.md#old-slug",
            line: 1,
            text: "",
            linkType: "markdown",
            reason: "legacy-slug",
          },
          {
            from: "a.md",
            target: "b.md#gone",
            line: 2,
            text: "",
            linkType: "markdown",
            reason: "missing-heading",
          },
        ],
        ambiguous: [],
      }),
    } as unknown as GraphDatabase;
    expect(computeLinkHealthCounts(db)).toEqual({ broken: 1, ambiguous: 0 });
  });
});
