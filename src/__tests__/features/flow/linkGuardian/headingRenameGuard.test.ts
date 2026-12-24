import {
  buildAnchorRewriteEdits,
  createSaveBurstTracker,
  diffHeadings,
  diffStoredHeadings,
  headingTextSimilarity,
  planHeadingSaveAction,
  planStoredHeadingAction,
} from "../../../../features/flow/linkGuardian/headingRenameGuard";
import { extractHeadings } from "../../../../core/graph/brokenLinkQuery";
import type { MarkdownLinkRecord } from "../../../../core/graph/brokenLinkQuery";

const workspacePath = "/ws";

function link(
  sourcePath: string,
  rawTarget: string,
  lineNumber = 1,
): MarkdownLinkRecord {
  return { sourcePath, rawTarget, lineNumber, context: "" };
}

const BEFORE = [
  "# Guide",
  "",
  "## Setup",
  "",
  "Install the tool and run it.",
  "",
  "## Usage",
  "",
  "Call the command.",
].join("\n");

describe("extractHeadings", () => {
  it("returns headings in document order with level and GitHub-style slug, skipping fenced code", () => {
    const content = "# A\n```\n# not a heading\n```\n## B ##\n## B\n";
    expect(
      extractHeadings(content).map((h) => [h.level, h.text, h.slug]),
    ).toEqual([
      [1, "A", "a"],
      [2, "B", "b"],
      [2, "B", "b-1"],
    ]);
  });
});

describe("headingTextSimilarity", () => {
  it("scores near-identical text high and unrelated text low", () => {
    expect(
      headingTextSimilarity("Getting Started", "Getting started guide"),
    ).toBeGreaterThanOrEqual(0.5);
    expect(
      headingTextSimilarity("Install", "Installation"),
    ).toBeGreaterThanOrEqual(0.5);
    expect(headingTextSimilarity("Setup", "Changelog")).toBeLessThan(0.5);
  });
});

describe("diffHeadings", () => {
  it("reports no change when slugs are identical", () => {
    expect(diffHeadings(BEFORE, BEFORE + "\nmore body text")).toEqual({
      kind: "none",
    });
  });

  it("detects a confident rename by similar text at the same position", () => {
    const after = BEFORE.replace("## Setup", "## Setup steps");
    const diff = diffHeadings(BEFORE, after);
    expect(diff.kind).toBe("rename");
    if (diff.kind !== "rename") return;
    expect(diff.oldHeading.slug).toBe("setup");
    expect(diff.newHeading.slug).toBe("setup-steps");
  });

  it("detects a confident rename with dissimilar text when the section body is unchanged (Setup -> Configuration)", () => {
    const after = BEFORE.replace("## Setup", "## Configuration");
    const diff = diffHeadings(BEFORE, after);
    expect(diff.kind).toBe("rename");
    if (diff.kind !== "rename") return;
    expect(diff.newHeading.slug).toBe("configuration");
  });

  it("treats an unrelated replacement (dissimilar text AND new body) as ambiguous", () => {
    const after = BEFORE.replace("## Setup", "## Changelog").replace(
      "Install the tool and run it.",
      "v2 shipped last week.",
    );
    expect(diffHeadings(BEFORE, after)).toEqual({ kind: "ambiguous" });
  });

  it("treats a level change at the same position as ambiguous", () => {
    const after = BEFORE.replace("## Setup", "### Setup steps");
    expect(diffHeadings(BEFORE, after)).toEqual({ kind: "ambiguous" });
  });

  it("treats multiple headings changed in one save as ambiguous", () => {
    const after = BEFORE.replace("## Setup", "## Setup steps").replace(
      "## Usage",
      "## Usage notes",
    );
    expect(diffHeadings(BEFORE, after)).toEqual({ kind: "ambiguous" });
  });

  it("detects a pure removal when the remaining headings are an in-order subset", () => {
    const after = ["# Guide", "", "## Usage", "", "Call the command."].join(
      "\n",
    );
    const diff = diffHeadings(BEFORE, after);
    expect(diff.kind).toBe("removal");
    if (diff.kind !== "removal") return;
    expect(diff.removed.map((h) => h.slug)).toEqual(["setup"]);
  });

  it("ignores pure additions (no anchor can break)", () => {
    const after = BEFORE + "\n\n## FAQ\n";
    expect(diffHeadings(BEFORE, after)).toEqual({ kind: "none" });
  });
});

describe("planHeadingSaveAction", () => {
  const renamed = BEFORE.replace("## Setup", "## Configuration");

  it("proposes a repair for a confident rename with one matching backlink", () => {
    const action = planHeadingSaveAction({
      beforeContent: BEFORE,
      afterContent: renamed,
      savedRelPath: "docs/a.md",
      workspacePath,
      allLinks: [
        link("notes/b.md", "../docs/a.md#setup", 3),
        link("notes/b.md", "../docs/a.md#usage", 4),
        link("notes/c.md", "../docs/other.md#setup", 1),
      ],
    });
    expect(action.kind).toBe("repair");
    if (action.kind !== "repair") return;
    expect(action.oldHeading.slug).toBe("setup");
    expect(action.newHeading.slug).toBe("configuration");
    expect(action.backlinks.map((b) => [b.sourcePath, b.rawTarget])).toEqual([
      ["notes/b.md", "../docs/a.md#setup"],
    ]);
  });

  it("does nothing for a confident rename when the file has zero backlinks (FR-008)", () => {
    expect(
      planHeadingSaveAction({
        beforeContent: BEFORE,
        afterContent: renamed,
        savedRelPath: "docs/a.md",
        workspacePath,
        allLinks: [link("notes/c.md", "./other.md#setup")],
      }),
    ).toEqual({ kind: "none" });
  });

  it("does nothing when backlinks exist but none use the old heading's anchor (FR-008)", () => {
    expect(
      planHeadingSaveAction({
        beforeContent: BEFORE,
        afterContent: renamed,
        savedRelPath: "docs/a.md",
        workspacePath,
        allLinks: [
          link("notes/b.md", "../docs/a.md"),
          link("notes/b.md", "../docs/a.md#usage"),
        ],
      }),
    ).toEqual({ kind: "none" });
  });

  it("does nothing for an ambiguous diff even when backlinks would break (FR-009)", () => {
    const after = BEFORE.replace("## Setup", "## Configuration").replace(
      "## Usage",
      "## Running",
    );
    expect(
      planHeadingSaveAction({
        beforeContent: BEFORE,
        afterContent: after,
        savedRelPath: "docs/a.md",
        workspacePath,
        allLinks: [
          link("notes/b.md", "../docs/a.md#setup"),
          link("notes/b.md", "../docs/a.md#usage"),
        ],
      }),
    ).toEqual({ kind: "none" });
  });

  it("produces warning data (not a rewrite) when a heading with backlinks is removed (FR-013)", () => {
    const after = ["# Guide", "", "## Usage", "", "Call the command."].join(
      "\n",
    );
    const action = planHeadingSaveAction({
      beforeContent: BEFORE,
      afterContent: after,
      savedRelPath: "docs/a.md",
      workspacePath,
      allLinks: [
        link("notes/b.md", "../docs/a.md#setup", 7),
        link("notes/b.md", "../docs/a.md#usage"),
      ],
    });
    expect(action.kind).toBe("warn-removed");
    if (action.kind !== "warn-removed") return;
    expect(action.removed).toHaveLength(1);
    expect(action.removed[0].heading.slug).toBe("setup");
    expect(
      action.removed[0].backlinks.map((b) => [b.sourcePath, b.lineNumber]),
    ).toEqual([["notes/b.md", 7]]);
  });

  it("does nothing when a removed heading has no backlinks", () => {
    const after = ["# Guide", "", "## Usage", "", "Call the command."].join(
      "\n",
    );
    expect(
      planHeadingSaveAction({
        beforeContent: BEFORE,
        afterContent: after,
        savedRelPath: "docs/a.md",
        workspacePath,
        allLinks: [link("notes/b.md", "../docs/a.md#usage")],
      }),
    ).toEqual({ kind: "none" });
  });
});

describe("diffStoredHeadings (external content changes, FR-006)", () => {
  const stored = extractHeadings(BEFORE);

  it("detects a confident rename by similar heading text", () => {
    const diff = diffStoredHeadings(
      stored,
      BEFORE.replace("## Setup", "## Setup steps"),
    );
    expect(diff.kind).toBe("rename");
    if (diff.kind !== "rename") return;
    expect(diff.oldHeading.slug).toBe("setup");
    expect(diff.newHeading.slug).toBe("setup-steps");
  });

  it("treats a dissimilar heading rename as ambiguous without section bodies", () => {
    expect(
      diffStoredHeadings(
        stored,
        BEFORE.replace("## Setup", "## Configuration"),
      ),
    ).toEqual({ kind: "ambiguous" });
  });

  it("detects a pure removal and ignores pure additions", () => {
    const removed = ["# Guide", "", "## Usage", "", "Call the command."].join(
      "\n",
    );
    const diff = diffStoredHeadings(stored, removed);
    expect(diff.kind).toBe("removal");
    if (diff.kind !== "removal") return;
    expect(diff.removed.map((h) => h.slug)).toEqual(["setup"]);
    expect(diffStoredHeadings(stored, BEFORE + "\n\n## FAQ\n")).toEqual({
      kind: "none",
    });
  });
});

describe("planStoredHeadingAction", () => {
  const stored = extractHeadings(BEFORE);
  const after = BEFORE.replace("## Setup", "## Setup steps");

  it("proposes a repair for a confident rename with markdown and wikilink anchors", () => {
    const action = planStoredHeadingAction({
      beforeHeadings: stored,
      afterContent: after,
      changedRelPath: "docs/a.md",
      workspacePath,
      allLinks: [
        link("notes/b.md", "../docs/a.md#setup", 3),
        link("notes/b.md", "../docs/a.md#usage", 4),
      ],
      allWikilinks: [
        {
          sourcePath: "notes/b.md",
          target: "docs/a",
          fragment: "setup",
          lineNumber: 2,
          resolvedPath: "docs/a.md",
        },
      ],
    });
    expect(action.kind).toBe("repair");
    if (action.kind !== "repair") return;
    expect(action.oldHeading.slug).toBe("setup");
    expect(action.newHeading.slug).toBe("setup-steps");
    expect(action.backlinks.map((b) => b.rawTarget)).toEqual([
      "../docs/a.md#setup",
    ]);
    expect(action.wikilinkBacklinks?.map((w) => w.lineNumber)).toEqual([2]);
  });

  it("produces warning data when a heading with backlinks is removed", () => {
    const removed = ["# Guide", "", "## Usage", "", "Call the command."].join(
      "\n",
    );
    const action = planStoredHeadingAction({
      beforeHeadings: stored,
      afterContent: removed,
      changedRelPath: "docs/a.md",
      workspacePath,
      allLinks: [link("notes/b.md", "../docs/a.md#setup", 7)],
    });
    expect(action.kind).toBe("warn-removed");
    if (action.kind !== "warn-removed") return;
    expect(action.removed[0].heading.slug).toBe("setup");
    expect(action.removed[0].backlinks[0].sourcePath).toBe("notes/b.md");
  });

  it("does nothing when the old anchor has no backlinks", () => {
    expect(
      planStoredHeadingAction({
        beforeHeadings: stored,
        afterContent: after,
        changedRelPath: "docs/a.md",
        workspacePath,
        allLinks: [link("notes/b.md", "../docs/a.md#usage")],
      }),
    ).toEqual({ kind: "none" });
  });
});

describe("buildAnchorRewriteEdits", () => {
  it("rewrites only anchors on the old slug that resolve to the saved file, preserving style", () => {
    const content = [
      'See [setup](../docs/a.md#setup "Title").',
      "Also [spaced](<../docs/a.md#setup>) and [usage](../docs/a.md#usage).",
      "Unrelated [other](./other.md#setup).",
      "[ref]: ../docs/a.md#setup",
    ].join("\n");
    const edits = buildAnchorRewriteEdits({
      backlinks: [
        {
          ...link("notes/b.md", "../docs/a.md#setup"),
          resolvedAbsolutePath: "/ws/docs/a.md",
        },
      ],
      oldSlug: "setup",
      newSlug: "configuration",
      targetRelPath: "docs/a.md",
      workspacePath,
      readFile: () => content,
    });
    expect(edits).toHaveLength(1);
    expect(edits[0].fsPath).toBe("/ws/notes/b.md");
    expect(edits[0].replacements).toBe(3);
    expect(edits[0].newContent).toBe(
      [
        'See [setup](../docs/a.md#configuration "Title").',
        "Also [spaced](<../docs/a.md#configuration>) and [usage](../docs/a.md#usage).",
        "Unrelated [other](./other.md#setup).",
        "[ref]: ../docs/a.md#configuration",
      ].join("\n"),
    );
  });

  it("skips files that can no longer be read", () => {
    expect(
      buildAnchorRewriteEdits({
        backlinks: [
          {
            ...link("notes/b.md", "../docs/a.md#setup"),
            resolvedAbsolutePath: "/ws/docs/a.md",
          },
        ],
        oldSlug: "setup",
        newSlug: "configuration",
        targetRelPath: "docs/a.md",
        workspacePath,
        readFile: () => null,
      }),
    ).toEqual([]);
  });
});

describe("createSaveBurstTracker", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("diffs against the pre-save baseline captured at will-save, independent of later index updates", () => {
    const settled = jest.fn();
    let disk = "before";
    const tracker = createSaveBurstTracker({
      settleMs: 1000,
      onSettled: settled,
    });

    tracker.willSave("a.md", () => disk);
    disk = "after"; // the save lands; any indexer may now re-read the file
    tracker.didSave("a.md", "after");
    jest.advanceTimersByTime(1000);

    expect(settled).toHaveBeenCalledWith("a.md", "before", "after");
  });

  it("collapses a burst of auto-saves into one evaluation from the first baseline to the last content", () => {
    const settled = jest.fn();
    const tracker = createSaveBurstTracker({
      settleMs: 1000,
      onSettled: settled,
    });

    tracker.willSave("a.md", () => "## Setup");
    tracker.didSave("a.md", "## Setu");
    jest.advanceTimersByTime(500);
    tracker.willSave("a.md", () => "## Setu");
    tracker.didSave("a.md", "## Configuration");
    jest.advanceTimersByTime(1000);

    expect(settled).toHaveBeenCalledTimes(1);
    expect(settled).toHaveBeenCalledWith(
      "a.md",
      "## Setup",
      "## Configuration",
    );
  });

  it("evaluates a manual save without waiting for the settle window", () => {
    const settled = jest.fn();
    const tracker = createSaveBurstTracker({
      settleMs: 1000,
      onSettled: settled,
    });

    tracker.willSave("a.md", () => "x", true);
    tracker.didSave("a.md", "y");
    jest.advanceTimersByTime(0);

    expect(settled).toHaveBeenCalledWith("a.md", "x", "y");
  });

  it("ignores a did-save with no captured baseline (e.g. a brand-new file)", () => {
    const settled = jest.fn();
    const tracker = createSaveBurstTracker({
      settleMs: 1000,
      onSettled: settled,
    });

    tracker.willSave("new.md", () => null);
    tracker.didSave("new.md", "content");
    tracker.didSave("other.md", "content");
    jest.advanceTimersByTime(2000);

    expect(settled).not.toHaveBeenCalled();
  });
});

describe("buildAnchorRewriteEdits — ignore list (spec 155)", () => {
  const backlinks = ["notes/b.md", "skip/c.md"].map((src) => ({
    ...link(src, "../docs/a.md#setup"),
    resolvedAbsolutePath: "/ws/docs/a.md",
  }));
  const run = (isIgnored: (rel: string) => boolean) =>
    buildAnchorRewriteEdits({
      backlinks,
      oldSlug: "setup",
      newSlug: "configuration",
      targetRelPath: "docs/a.md",
      workspacePath,
      readFile: () => "[s](../docs/a.md#setup)",
      isIgnored,
    });

  it("skips ignored sources and still edits the others", () => {
    const edits = run((rel) => rel.startsWith("skip/"));
    expect(edits).toHaveLength(1);
    expect(edits[0].fsPath).toContain("b.md");
  });

  it("edits every source when nothing is ignored", () => {
    expect(run(() => false)).toHaveLength(2);
  });
});
