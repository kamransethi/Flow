/**
 * Tests for linkHealthModel.ts — the pure model behind the Link health view,
 * its diagnostics and its fixes (spec 125, WP-A2).
 */
import * as path from "path";
import {
  applyLinkFixToLine,
  describeIssue,
  diagnosticMessage,
  filterIssuesToScope,
  groupIssuesByFile,
  headingCandidates,
  headingTargetPath,
  issuesFromHealth,
  pathCandidates,
  type LinkIssue,
} from "../../../../core/graph/linkHealthModel";
import type { LinkHealth } from "../../../../core/graph/linkHealth";

const WS = path.resolve("/ws");

const health: LinkHealth = {
  broken: [
    {
      from: "notes/b.md",
      target: "./gone.md",
      line: 4,
      text: "see [gone](./gone.md)",
      linkType: "markdown",
      reason: "missing-file",
    },
    {
      from: "a.md",
      target: "old/dir/topic",
      line: 2,
      text: "[[old/dir/topic]]",
      linkType: "wikilink",
      reason: "unresolved-wikilink",
    },
    {
      from: "notes/b.md",
      target: "./c.md#intro",
      line: 1,
      text: "[c](./c.md#intro)",
      linkType: "markdown",
      reason: "missing-heading",
    },
  ],
  ambiguous: [
    {
      from: "a.md",
      target: "readme",
      line: 7,
      text: "[[readme]]",
      candidates: ["x/readme.md", "readme.md"],
      chosen: "readme.md",
    },
  ],
};

function issue(i: number): LinkIssue {
  return issuesFromHealth(WS, health)[i];
}

describe("issuesFromHealth", () => {
  it("flattens broken then ambiguous links with kinds and reasons", () => {
    const issues = issuesFromHealth(WS, health);
    expect(issues.map((i) => [i.file, i.kind, i.reason])).toEqual([
      ["notes/b.md", "broken", "missing-file"],
      ["a.md", "broken", "unresolved-wikilink"],
      ["notes/b.md", "broken", "missing-heading"],
      ["a.md", "ambiguous", "ambiguous-wikilink"],
    ]);
    expect(issues[3].candidates).toEqual(["x/readme.md", "readme.md"]);
    expect(issues.every((i) => i.workspacePath === WS)).toBe(true);
  });
});

describe("groupIssuesByFile", () => {
  it("groups by file (A–Z) with links sorted by line", () => {
    const groups = groupIssuesByFile(issuesFromHealth(WS, health));
    expect(groups.map((g) => g.file)).toEqual(["a.md", "notes/b.md"]);
    expect(groups[1].issues.map((i) => i.line)).toEqual([1, 4]);
    expect(groups[0].issues.map((i) => i.line)).toEqual([2, 7]);
  });
});

describe("filterIssuesToScope", () => {
  const issues = issuesFromHealth(WS, health);
  it("returns everything without a scope", () => {
    expect(filterIssuesToScope(issues, undefined)).toHaveLength(4);
  });
  it("keeps only files under the folder", () => {
    const scoped = filterIssuesToScope(issues, path.join(WS, "notes"));
    expect(scoped.map((i) => i.file)).toEqual(["notes/b.md", "notes/b.md"]);
  });
  it("does not match a sibling folder sharing a prefix", () => {
    expect(filterIssuesToScope(issues, path.join(WS, "not"))).toHaveLength(0);
  });
  it("accepts a single file as the scope", () => {
    expect(filterIssuesToScope(issues, path.join(WS, "a.md"))).toHaveLength(2);
  });
});

describe("diagnosticMessage", () => {
  it("names the target and the problem", () => {
    expect(diagnosticMessage(issue(0))).toBe(
      "Broken link: ./gone.md points to a file that does not exist.",
    );
    expect(diagnosticMessage(issue(3))).toBe(
      "Ambiguous link: [[readme]] matches 2 notes and resolves to readme.md.",
    );
  });
});

describe("pathCandidates", () => {
  it("lists an ambiguous link's notes, nearest first, marking the current one", () => {
    expect(pathCandidates(issue(3), [])).toEqual([
      { kind: "path", relPath: "readme.md", current: true },
      { kind: "path", relPath: "x/readme.md", current: false },
    ]);
  });
  it("finds files with the missing file's name", () => {
    const c = pathCandidates(issue(0), [
      "archive/gone.md",
      "notes/moved/GONE.md",
      "other.md",
      "archive/gone.md",
    ]);
    expect(c).toEqual([
      { kind: "path", relPath: "archive/gone.md" },
      { kind: "path", relPath: "notes/moved/GONE.md" },
    ]);
  });
  it("finds notes named like a broken folder-qualified wikilink", () => {
    expect(
      pathCandidates(issue(1), ["new/topic.md", "topic.png", "z.md"]),
    ).toEqual([{ kind: "path", relPath: "new/topic.md" }]);
  });
  it("has no path candidates for a missing heading", () => {
    expect(pathCandidates(issue(2), ["notes/c.md"])).toEqual([]);
  });
});

describe("heading repairs", () => {
  it("targets the linked file and offers its headings", () => {
    expect(headingTargetPath(issue(2))).toBe(path.join(WS, "notes", "c.md"));
    expect(headingCandidates(issue(2), "# Introduction\n\n## Setup\n")).toEqual(
      [
        { kind: "heading", slug: "introduction", text: "Introduction" },
        { kind: "heading", slug: "setup", text: "Setup" },
      ],
    );
  });
  it("targets the source file for an own-file anchor", () => {
    const own: LinkIssue = { ...issue(2), target: "#nope" };
    expect(headingTargetPath(own)).toBe(path.join(WS, "notes", "b.md"));
  });
});

describe("applyLinkFixToLine", () => {
  it("repoints a missing markdown file, relative to the source", () => {
    expect(
      applyLinkFixToLine("see [gone](./gone.md) and more", issue(0), {
        kind: "path",
        relPath: "archive/gone.md",
      }),
    ).toBe("see [gone](../archive/gone.md) and more");
  });
  it("replaces a missing heading's fragment, keeping the file", () => {
    expect(
      applyLinkFixToLine("[c](./c.md#intro)", issue(2), {
        kind: "heading",
        slug: "introduction",
        text: "Introduction",
      }),
    ).toBe("[c](./c.md#introduction)");
  });
  it("qualifies an ambiguous wikilink and keeps its visible text", () => {
    expect(
      applyLinkFixToLine("Read [[Readme]] first", issue(3), {
        kind: "path",
        relPath: "x/readme.md",
      }),
    ).toBe("Read [[x/readme|Readme]] first");
  });
  it("keeps an existing alias and heading", () => {
    expect(
      applyLinkFixToLine("[[readme#Install|docs]]", issue(3), {
        kind: "path",
        relPath: "x/readme.md",
      }),
    ).toBe("[[x/readme#Install|docs]]");
  });
  it("returns null when the link is no longer on the line", () => {
    expect(
      applyLinkFixToLine("nothing here", issue(0), {
        kind: "path",
        relPath: "archive/gone.md",
      }),
    ).toBeNull();
  });
});

describe("legacy-slug issues (spec 149)", () => {
  const legacy: LinkIssue = {
    workspacePath: WS,
    file: "notes/b.md",
    line: 1,
    target: "./c.md#webview-host-message",
    text: "[c](./c.md#webview-host-message)",
    linkType: "markdown",
    kind: "broken",
    reason: "legacy-slug",
    suggestedSlug: "webview--host-message",
    candidates: [],
  };

  it("carries the GitHub slug from the health report", () => {
    const [i] = issuesFromHealth(WS, {
      broken: [
        {
          from: "notes/b.md",
          target: legacy.target,
          line: 1,
          text: legacy.text,
          linkType: "markdown",
          reason: "legacy-slug",
          suggestedSlug: "webview--host-message",
        },
      ],
      ambiguous: [],
    });
    expect(i).toMatchObject({
      reason: "legacy-slug",
      suggestedSlug: "webview--host-message",
    });
  });

  it("explains the old slug and names the new one", () => {
    expect(describeIssue(legacy)).toBe("Old heading anchor");
    expect(diagnosticMessage(legacy)).toBe(
      "Anchor uses an old Flow slug: ./c.md#webview-host-message; update to #webview--host-message.",
    );
  });

  it("offers exactly the GitHub slug and rewrites the fragment", () => {
    expect(headingTargetPath(legacy)).toBe(path.join(WS, "notes/c.md"));
    const candidates = headingCandidates(
      legacy,
      "# C\n\n## Webview ↔ host message\n",
    );
    expect(candidates).toEqual([
      {
        kind: "heading",
        slug: "webview--host-message",
        text: "Webview ↔ host message",
      },
    ]);
    expect(applyLinkFixToLine(legacy.text, legacy, candidates[0])).toBe(
      "[c](./c.md#webview--host-message)",
    );
  });
});
