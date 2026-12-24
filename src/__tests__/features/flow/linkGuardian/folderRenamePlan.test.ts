import {
  buildBatchRenamePlan,
  countRenameWork,
  nestedMarkdownFilesInMovedFolder,
  rebaseOwnLinks,
  remapMovedPath,
  type RenameJob,
} from "../../../../features/flow/linkGuardian/renameEditPlan";

/** In-memory filesystem: path → content. */
function memFs(files: Record<string, string>) {
  return {
    readFile: (p: string) => {
      if (!(p in files)) throw new Error(`ENOENT: ${p}`);
      return files[p];
    },
    fileExists: (p: string) =>
      p in files || Object.keys(files).some((f) => f.startsWith(p + "/")),
  };
}

describe("remapMovedPath", () => {
  const moves = [{ oldFsPath: "/ws/docs", newFsPath: "/ws/archive/docs" }];

  it("re-bases a path nested under a moved folder", () => {
    expect(remapMovedPath("/ws/docs/sub/a.md", moves)).toBe(
      "/ws/archive/docs/sub/a.md",
    );
  });

  it("re-bases the moved folder itself", () => {
    expect(remapMovedPath("/ws/docs", moves)).toBe("/ws/archive/docs");
  });

  it("does not treat a sibling sharing a name prefix as nested", () => {
    expect(remapMovedPath("/ws/docs-old/a.md", moves)).toBe(
      "/ws/docs-old/a.md",
    );
  });
});

describe("rebaseOwnLinks", () => {
  const moves = [{ oldFsPath: "/ws/docs", newFsPath: "/ws/archive/docs" }];

  it("re-bases a link that points outside the moved folder", () => {
    const result = rebaseOwnLinks(
      "See [b](../b.md) and ![img](../img/x.png).",
      "/ws/docs/a.md",
      "/ws/archive/docs/a.md",
      moves,
    );
    expect(result.content).toBe(
      "See [b](../../b.md) and ![img](../../img/x.png).",
    );
    expect(result.replacements).toBe(2);
  });

  it("leaves links that still resolve (inside the folder, external, anchors) untouched", () => {
    const content =
      "[sib](./sib.md) [deep](sub/c.md) [web](https://x.io/a.md) [top](#h) [mail](mailto:a@b.c)";
    const result = rebaseOwnLinks(
      content,
      "/ws/docs/a.md",
      "/ws/archive/docs/a.md",
      moves,
    );
    expect(result.content).toBe(content);
    expect(result.replacements).toBe(0);
  });

  it("preserves a #fragment and a link title while re-basing", () => {
    const result = rebaseOwnLinks(
      '[b](../b.md#setup "Setup")',
      "/ws/docs/a.md",
      "/ws/archive/docs/a.md",
      moves,
    );
    expect(result.content).toBe('[b](../../b.md#setup "Setup")');
  });

  it("uses each nested file's own depth for the re-based path", () => {
    const result = rebaseOwnLinks(
      "[b](../../b.md)",
      "/ws/docs/sub/deep.md",
      "/ws/archive/docs/sub/deep.md",
      moves,
    );
    expect(result.content).toBe("[b](../../../b.md)");
  });
});

describe("nestedMarkdownFilesInMovedFolder", () => {
  it("maps indexed docs under the old folder to their new location, markdown only", () => {
    const fs = memFs({
      "/ws/archive/docs/a.md": "",
      "/ws/archive/docs/sub/c.md": "",
      "/ws/archive/docs/pic.png": "",
    });
    const nested = nestedMarkdownFilesInMovedFolder(
      ["docs/a.md", "docs/sub/c.md", "docs/pic.png", "other.md", "docs-x/z.md"],
      "/ws/docs",
      "/ws/archive/docs",
      "/ws",
      fs.fileExists,
    );
    expect(nested.sort()).toEqual([
      "/ws/archive/docs/a.md",
      "/ws/archive/docs/sub/c.md",
    ]);
  });

  it("also accepts docs already re-indexed at the new location, without duplicates", () => {
    const fs = memFs({ "/ws/archive/docs/a.md": "" });
    const nested = nestedMarkdownFilesInMovedFolder(
      ["docs/a.md", "archive/docs/a.md"],
      "/ws/docs",
      "/ws/archive/docs",
      "/ws",
      fs.fileExists,
    );
    expect(nested).toEqual(["/ws/archive/docs/a.md"]);
  });
});

describe("buildBatchRenamePlan — folder move", () => {
  it("re-bases outbound links inside the moved folder in the same edit set as inbound backlink fixes", async () => {
    // docs/a.md links out to b.md and in to its sibling; outside.md links into docs/.
    const files = memFs({
      "/ws/archive/docs/a.md": "[b](../b.md) [sib](./sib.md)",
      "/ws/archive/docs/sib.md": "[a](./a.md)",
      "/ws/b.md": "# B",
      "/ws/outside.md": "[a](./docs/a.md)",
    });
    const job: RenameJob = {
      oldFsPath: "/ws/docs",
      newFsPath: "/ws/archive/docs",
      isDirectory: true,
      workspacePath: "/ws",
      movedFileContent: null,
      nestedFiles: ["/ws/archive/docs/a.md", "/ws/archive/docs/sib.md"],
      backlinks: [
        {
          sourcePath: "outside.md",
          rawTarget: "./docs/a.md",
          lineNumber: 1,
          context: "",
          resolvedAbsolutePath: "/ws/docs/a.md",
        },
        // Intra-folder link still indexed under the OLD path: the source no
        // longer exists there, and its relative link is still valid.
        {
          sourcePath: "docs/sib.md",
          rawTarget: "./a.md",
          lineNumber: 1,
          context: "",
          resolvedAbsolutePath: "/ws/docs/a.md",
        },
      ],
    };

    const plan = await buildBatchRenamePlan({ jobs: [job], ...files });

    expect(plan.cancelled).toBe(false);
    const byPath = Object.fromEntries(
      plan.edits.map((e) => [e.fsPath, e.newContent]),
    );
    expect(byPath).toEqual({
      "/ws/outside.md": "[a](./archive/docs/a.md)",
      "/ws/archive/docs/a.md": "[b](../../b.md) [sib](./sib.md)",
    });
    expect(plan.refsFixed).toBe(2);
    expect(plan.jobs[0].ownLinkFiles).toEqual(["/ws/archive/docs/a.md"]);
    expect(plan.edits.every((e) => e.workspacePath === "/ws")).toBe(true);
  });

  it("resolves two folders renamed in one batch independently, without cross-contamination", async () => {
    // alpha/x.md links to beta/y.md and vice versa; both folders move at once,
    // to different depths. shared.md links into both.
    const files = memFs({
      "/ws/new/alpha2/x.md": "[y](../beta/y.md) [s](../shared.md)",
      "/ws/beta2/y.md": "[x](../alpha/x.md)",
      "/ws/shared.md": "[x](./alpha/x.md) [y](./beta/y.md)",
    });
    const alphaJob: RenameJob = {
      oldFsPath: "/ws/alpha",
      newFsPath: "/ws/new/alpha2",
      isDirectory: true,
      workspacePath: "/ws",
      movedFileContent: null,
      nestedFiles: ["/ws/new/alpha2/x.md"],
      backlinks: [
        {
          sourcePath: "shared.md",
          rawTarget: "./alpha/x.md",
          lineNumber: 1,
          context: "",
          resolvedAbsolutePath: "/ws/alpha/x.md",
        },
        {
          sourcePath: "beta/y.md",
          rawTarget: "../alpha/x.md",
          lineNumber: 1,
          context: "",
          resolvedAbsolutePath: "/ws/alpha/x.md",
        },
      ],
    };
    const betaJob: RenameJob = {
      oldFsPath: "/ws/beta",
      newFsPath: "/ws/beta2",
      isDirectory: true,
      workspacePath: "/ws",
      movedFileContent: null,
      nestedFiles: ["/ws/beta2/y.md"],
      backlinks: [
        {
          sourcePath: "shared.md",
          rawTarget: "./beta/y.md",
          lineNumber: 1,
          context: "",
          resolvedAbsolutePath: "/ws/beta/y.md",
        },
        {
          sourcePath: "alpha/x.md",
          rawTarget: "../beta/y.md",
          lineNumber: 1,
          context: "",
          resolvedAbsolutePath: "/ws/beta/y.md",
        },
      ],
    };

    const expected = {
      "/ws/shared.md": "[x](./new/alpha2/x.md) [y](./beta2/y.md)",
      "/ws/new/alpha2/x.md": "[y](../../beta2/y.md) [s](../../shared.md)",
      "/ws/beta2/y.md": "[x](../new/alpha2/x.md)",
    };

    for (const jobs of [
      [alphaJob, betaJob],
      [betaJob, alphaJob],
    ]) {
      const plan = await buildBatchRenamePlan({ jobs, ...files });
      // One edit per file — never two competing replacements of the same file.
      expect(plan.edits.map((e) => e.fsPath).sort()).toEqual(
        Object.keys(expected).sort(),
      );
      expect(
        Object.fromEntries(plan.edits.map((e) => [e.fsPath, e.newContent])),
      ).toEqual(expected);
    }
  });

  it("still handles a single-file rename (own links + backlinks)", async () => {
    const files = memFs({
      "/ws/docs/sub/new.md": "[sibling](./sibling.md)",
      "/ws/docs/sibling.md": "",
      "/ws/docs/other.md": "[old](./old.md)",
    });
    const plan = await buildBatchRenamePlan({
      jobs: [
        {
          oldFsPath: "/ws/docs/old.md",
          newFsPath: "/ws/docs/sub/new.md",
          isDirectory: false,
          workspacePath: "/ws",
          movedFileContent: "[sibling](./sibling.md)",
          nestedFiles: [],
          backlinks: [
            {
              sourcePath: "docs/other.md",
              rawTarget: "./old.md",
              lineNumber: 1,
              context: "",
              resolvedAbsolutePath: "/ws/docs/old.md",
            },
          ],
        },
      ],
      ...files,
    });
    expect(
      Object.fromEntries(plan.edits.map((e) => [e.fsPath, e.newContent])),
    ).toEqual({
      "/ws/docs/sub/new.md": "[sibling](../sibling.md)",
      "/ws/docs/other.md": "[old](./sub/new.md)",
    });
  });
});

describe("buildBatchRenamePlan — progress and cancellation", () => {
  const files = memFs({
    "/ws/archive/docs/a.md": "[b](../b.md)",
    "/ws/archive/docs/c.md": "[b](../b.md)",
    "/ws/outside.md": "[a](./docs/a.md)",
  });
  const job: RenameJob = {
    oldFsPath: "/ws/docs",
    newFsPath: "/ws/archive/docs",
    isDirectory: true,
    workspacePath: "/ws",
    movedFileContent: null,
    nestedFiles: ["/ws/archive/docs/a.md", "/ws/archive/docs/c.md"],
    backlinks: [
      {
        sourcePath: "outside.md",
        rawTarget: "./docs/a.md",
        lineNumber: 1,
        context: "",
        resolvedAbsolutePath: "/ws/docs/a.md",
      },
    ],
  };

  it("counts one unit of work per affected file", () => {
    expect(countRenameWork([job])).toBe(3);
  });

  it("reports progress once per file processed", async () => {
    const calls: Array<[number, number]> = [];
    await buildBatchRenamePlan({
      jobs: [job],
      ...files,
      checkpoint: (done, total) => {
        calls.push([done, total]);
        return true;
      },
    });
    expect(calls).toEqual([
      [0, 3],
      [1, 3],
      [2, 3],
    ]);
  });

  it("returns an empty, cancelled plan when the checkpoint requests cancellation", async () => {
    let seen = 0;
    const plan = await buildBatchRenamePlan({
      jobs: [job],
      ...files,
      checkpoint: async () => ++seen < 2,
    });
    expect(plan.cancelled).toBe(true);
    expect(plan.edits).toEqual([]);
    expect(plan.refsFixed).toBe(0);
  });
});
