import {
  parseArrivalsLog,
  parsePorcelainStatus,
} from "../../../features/gitSync/gitShareState";

describe("parsePorcelainStatus", () => {
  it("parses upstream counts and new/edited/deleted entries", () => {
    const out = [
      "## main...origin/main [ahead 2, behind 3]",
      " M Website Redesign.md",
      "A  Q1 Roadmap.md",
      "?? Team Handbook.md",
      " D Launch Checklist.md",
      "",
    ].join("\u0000");
    expect(parsePorcelainStatus(out)).toEqual({
      ahead: 2,
      behind: 3,
      hasUpstream: true,
      conflict: false,
      files: [
        { path: "Website Redesign.md", kind: "edited" },
        { path: "Q1 Roadmap.md", kind: "new" },
        { path: "Team Handbook.md", kind: "new" },
        { path: "Launch Checklist.md", kind: "deleted" },
      ],
    });
  });

  it("reads an upstream without counts as clean and up to date", () => {
    const p = parsePorcelainStatus("## main...origin/main\u0000");
    expect(p).toMatchObject({ ahead: 0, behind: 0, hasUpstream: true });
  });

  it("detects no upstream, gone upstream and conflicts", () => {
    expect(parsePorcelainStatus("## main\u0000").hasUpstream).toBe(false);
    expect(
      parsePorcelainStatus("## main...origin/main [gone]\u0000").hasUpstream,
    ).toBe(false);
    const conflict = parsePorcelainStatus(
      "## main...origin/main\u0000UU Team Handbook.md\u0000",
    );
    expect(conflict.conflict).toBe(true);
  });

  it("marks a detached workspace copy", () => {
    const detached = parsePorcelainStatus("## HEAD (no branch)\u0000");
    expect(detached.detached).toBe(true);
    expect(detached.hasUpstream).toBe(false);
  });

  it("uses the new path for renames and skips the old path token", () => {
    const files = parsePorcelainStatus(
      "## main...origin/main\u0000R  Q1 Roadmap.md\u0000old-roadmap.md\u0000?? Notes.md\u0000",
    ).files;
    expect(files).toEqual([
      { path: "Q1 Roadmap.md", kind: "edited" },
      { path: "Notes.md", kind: "new" },
    ]);
  });
});

describe("parseArrivalsLog", () => {
  it("collects each file once with the newest author", () => {
    const out = [
      "\u001eSam",
      "",
      "Q1 Roadmap.md",
      "Team Handbook.md",
      "",
      "\u001eAlex",
      "",
      "Team Handbook.md",
      "Launch Checklist.md",
      "",
    ].join("\n");
    expect(parseArrivalsLog(out)).toEqual([
      { path: "Q1 Roadmap.md", author: "Sam" },
      { path: "Team Handbook.md", author: "Sam" },
      { path: "Launch Checklist.md", author: "Alex" },
    ]);
  });
});
