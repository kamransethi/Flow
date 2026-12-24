import { buildBatchRenamePlan } from "../../../../features/flow/linkGuardian/renameEditPlan";

describe("buildBatchRenamePlan — single rename", () => {
  it("rewrites both the moved file's own links and other files' backlinks to it", async () => {
    const plan = await buildBatchRenamePlan({
      jobs: [
        {
          oldFsPath: "/ws/docs/old.md",
          newFsPath: "/ws/docs/sub/new.md",
          isDirectory: false,
          workspacePath: "/ws",
          backlinks: [
            {
              sourcePath: "docs/other.md",
              rawTarget: "./old.md",
              lineNumber: 1,
              context: "",
              resolvedAbsolutePath: "/ws/docs/old.md",
            },
          ],
          movedFileContent: "[sibling](./sibling.md)",
          nestedFiles: [],
        },
      ],
      readFile: (p: string) =>
        p === "/ws/docs/other.md" ? "[old](./old.md)" : "",
      fileExists: (p: string) =>
        p === "/ws/docs/sibling.md" || p === "/ws/docs/sub/new.md",
    });

    expect(plan.edits).toHaveLength(2);
    const otherEdit = plan.edits.find((e) => e.fsPath === "/ws/docs/other.md");
    expect(otherEdit?.newContent).toBe("[old](./sub/new.md)");
    const ownEdit = plan.edits.find((e) => e.fsPath === "/ws/docs/sub/new.md");
    expect(ownEdit?.newContent).toBe("[sibling](../sibling.md)");
    expect(plan.refsFixed).toBe(2);
  });

  it("rewrites backlinks pointing at a file nested inside a moved folder", async () => {
    const plan = await buildBatchRenamePlan({
      jobs: [
        {
          oldFsPath: "/ws/docs/oldfolder",
          newFsPath: "/ws/docs/newfolder",
          isDirectory: true,
          workspacePath: "/ws",
          backlinks: [
            {
              sourcePath: "docs/other.md",
              rawTarget: "./oldfolder/report.pdf",
              lineNumber: 1,
              context: "",
              resolvedAbsolutePath: "/ws/docs/oldfolder/report.pdf",
            },
          ],
          movedFileContent: null,
          nestedFiles: [],
        },
      ],
      readFile: (p: string) =>
        p === "/ws/docs/other.md" ? "[report](./oldfolder/report.pdf)" : "",
      fileExists: () => true,
    });

    const otherEdit = plan.edits.find((e) => e.fsPath === "/ws/docs/other.md");
    expect(otherEdit?.newContent).toBe("[report](./newfolder/report.pdf)");
    expect(plan.edits).toHaveLength(1);
  });

  it("produces no edits when the resolved new target does not exist on disk", async () => {
    const plan = await buildBatchRenamePlan({
      jobs: [
        {
          oldFsPath: "/ws/docs/old.md",
          newFsPath: "/ws/docs/new.md",
          isDirectory: false,
          workspacePath: "/ws",
          backlinks: [
            {
              sourcePath: "docs/other.md",
              rawTarget: "./old.md",
              lineNumber: 1,
              context: "",
              resolvedAbsolutePath: "/ws/docs/old.md",
            },
          ],
          movedFileContent: null,
          nestedFiles: [],
        },
      ],
      readFile: () => "[old](./old.md)",
      fileExists: () => false,
    });
    expect(plan.edits).toHaveLength(0);
    expect(plan.cancelled).toBe(false);
  });
});

describe("buildBatchRenamePlan — ignore list (spec 155)", () => {
  const hit = (sourcePath: string) => ({
    sourcePath,
    rawTarget: "./old.md",
    lineNumber: 1,
    context: "",
    resolvedAbsolutePath: "/ws/docs/old.md",
  });
  const job = (backlinks: ReturnType<typeof hit>[], moved: string | null) => ({
    oldFsPath: "/ws/docs/old.md",
    newFsPath: "/ws/docs/sub/new.md",
    isDirectory: false,
    workspacePath: "/ws",
    backlinks,
    movedFileContent: moved,
    nestedFiles: [],
  });
  const readFile = () => "[old](./old.md)";
  const fileExists = (p: string) =>
    p === "/ws/docs/sibling.md" || p === "/ws/docs/sub/new.md";

  it("does not edit an ignored backlink source but still edits a normal one", async () => {
    const plan = await buildBatchRenamePlan({
      jobs: [job([hit("skip/a.md"), hit("docs/b.md")], null)],
      readFile,
      fileExists,
      isIgnored: (rel) => rel.startsWith("skip/"),
    });
    expect(plan.edits.map((e) => e.fsPath)).toEqual(["/ws/docs/b.md"]);
  });

  it("leaves the own links of an ignored moved file alone", async () => {
    const jobs = [job([], "[sibling](./sibling.md)")];
    const ignored = await buildBatchRenamePlan({
      jobs,
      readFile,
      fileExists,
      isIgnored: (rel) => rel === "docs/old.md",
    });
    expect(ignored.edits).toHaveLength(0);
    const normal = await buildBatchRenamePlan({
      jobs,
      readFile,
      fileExists,
      isIgnored: () => false,
    });
    expect(normal.edits).toHaveLength(1);
  });
});
