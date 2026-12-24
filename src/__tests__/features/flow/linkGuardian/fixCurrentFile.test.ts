import { buildCurrentFileFixPlan } from "../../../../features/flow/linkGuardian/fixCurrentFile";

const workspacePath = "/ws";

describe("buildCurrentFileFixPlan", () => {
  it("fixes a broken link when exactly one document matches by basename", () => {
    const plan = buildCurrentFileFixPlan({
      content: "[report](./old/report.md)",
      sourceFsPath: "/ws/docs/current.md",
      sourceRelPath: "docs/current.md",
      workspacePath,
      thisFileLinks: [
        {
          sourcePath: "docs/current.md",
          rawTarget: "./old/report.md",
          lineNumber: 1,
          context: "",
        },
      ],
      documents: [{ path: "docs/new/report.md" }],
      fileExists: (p: string) => p === "/ws/docs/new/report.md",
    });

    expect(plan.newContent).toBe("[report](./new/report.md)");
    expect(plan.fixes).toEqual([
      {
        rawTarget: "./old/report.md",
        newHref: "./new/report.md",
        lineNumber: 1,
        occurrences: 1,
      },
    ]);
    expect(plan.skipped).toEqual([]);
  });

  it("skips when no document matches the broken target's basename", () => {
    const plan = buildCurrentFileFixPlan({
      content: "[report](./old/report.md)",
      sourceFsPath: "/ws/docs/current.md",
      sourceRelPath: "docs/current.md",
      workspacePath,
      thisFileLinks: [
        {
          sourcePath: "docs/current.md",
          rawTarget: "./old/report.md",
          lineNumber: 1,
          context: "",
        },
      ],
      documents: [{ path: "docs/unrelated.md" }],
      fileExists: () => false,
    });

    expect(plan.newContent).toBe("[report](./old/report.md)");
    expect(plan.fixes).toEqual([]);
    expect(plan.skipped).toEqual([
      {
        rawTarget: "./old/report.md",
        lineNumber: 1,
        occurrences: 1,
        reason: "no-candidate",
      },
    ]);
  });

  it("skips as ambiguous when multiple documents share the broken target's basename", () => {
    const plan = buildCurrentFileFixPlan({
      content: "[report](./old/report.md)",
      sourceFsPath: "/ws/docs/current.md",
      sourceRelPath: "docs/current.md",
      workspacePath,
      thisFileLinks: [
        {
          sourcePath: "docs/current.md",
          rawTarget: "./old/report.md",
          lineNumber: 1,
          context: "",
        },
      ],
      documents: [{ path: "docs/a/report.md" }, { path: "docs/b/report.md" }],
      fileExists: (p: string) => p !== "/ws/docs/old/report.md",
    });

    expect(plan.fixes).toEqual([]);
    expect(plan.skipped).toEqual([
      {
        rawTarget: "./old/report.md",
        lineNumber: 1,
        occurrences: 1,
        reason: "ambiguous",
      },
    ]);
  });

  it("leaves links alone when they already resolve on disk", () => {
    const plan = buildCurrentFileFixPlan({
      content: "[report](./report.md)",
      sourceFsPath: "/ws/docs/current.md",
      sourceRelPath: "docs/current.md",
      workspacePath,
      thisFileLinks: [
        {
          sourcePath: "docs/current.md",
          rawTarget: "./report.md",
          lineNumber: 1,
          context: "",
        },
      ],
      documents: [{ path: "docs/report.md" }],
      fileExists: (p: string) => p === "/ws/docs/report.md",
    });

    expect(plan.newContent).toBe("[report](./report.md)");
    expect(plan.fixes).toEqual([]);
    expect(plan.skipped).toEqual([]);
  });

  it("fixes every occurrence of the same broken target in one pass", () => {
    const plan = buildCurrentFileFixPlan({
      content: "[a](./old/report.md) and [b](./old/report.md)",
      sourceFsPath: "/ws/docs/current.md",
      sourceRelPath: "docs/current.md",
      workspacePath,
      thisFileLinks: [
        {
          sourcePath: "docs/current.md",
          rawTarget: "./old/report.md",
          lineNumber: 1,
          context: "",
        },
        {
          sourcePath: "docs/current.md",
          rawTarget: "./old/report.md",
          lineNumber: 1,
          context: "",
        },
      ],
      documents: [{ path: "docs/new/report.md" }],
      fileExists: (p: string) => p === "/ws/docs/new/report.md",
    });

    expect(plan.newContent).toBe(
      "[a](./new/report.md) and [b](./new/report.md)",
    );
    expect(plan.fixes).toEqual([
      {
        rawTarget: "./old/report.md",
        newHref: "./new/report.md",
        lineNumber: 1,
        occurrences: 2,
      },
    ]);
  });
});

describe("buildCurrentFileFixPlan — ignore list (spec 155)", () => {
  const base = {
    content: "[report](./old/report.md)",
    sourceFsPath: "/ws/docs/current.md",
    sourceRelPath: "docs/current.md",
    workspacePath,
    thisFileLinks: [
      {
        sourcePath: "docs/current.md",
        rawTarget: "./old/report.md",
        lineNumber: 1,
        context: "",
      },
    ],
    documents: [{ path: "docs/new/report.md" }],
    fileExists: (p: string) => p === "/ws/docs/new/report.md",
  };

  it("returns an empty plan flagged ignored for an ignored file", () => {
    const plan = buildCurrentFileFixPlan({ ...base, isIgnored: () => true });
    expect(plan).toEqual({
      newContent: base.content,
      fixes: [],
      skipped: [],
      ignored: true,
    });
  });

  it("still fixes a file that is not ignored", () => {
    const plan = buildCurrentFileFixPlan({ ...base, isIgnored: () => false });
    expect(plan.fixes).toHaveLength(1);
    expect(plan.ignored).toBeUndefined();
  });
});
