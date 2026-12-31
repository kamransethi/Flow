/** @jest-environment node */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";

jest.mock("../../../features/flow/flowWikilinkQueries", () => ({
  getScopedProjectionContexts: jest.fn(),
}));
jest.mock("../../../features/flow/linkGuardian/linkHealthView", () => ({
  getLinkHealthRegistration: jest.fn(),
}));
jest.mock("../../../core/graph/sheetStore", () => ({
  getAllDocumentsWithMeta: jest.fn(),
  getAllTypedPropertiesByDocId: jest.fn(),
}));

import { getScopedProjectionContexts } from "../../../features/flow/flowWikilinkQueries";
import { getLinkHealthRegistration } from "../../../features/flow/linkGuardian/linkHealthView";
import { getAllDocumentsWithMeta } from "../../../core/graph/sheetStore";
import {
  readHomeBadge,
  readPipelineData,
} from "../../../features/home/homeSources";
import { createHomeStatusStore } from "../../../features/home/homeStatusWrite";

const contextsMock = getScopedProjectionContexts as jest.Mock;
const registrationMock = getLinkHealthRegistration as jest.Mock;
const docsMock = getAllDocumentsWithMeta as jest.Mock;
const workspace = vscode.workspace as unknown as {
  workspaceFolders?: Array<{
    uri: { fsPath: string };
    name: string;
    index: number;
  }>;
};

function setupVault(files: Record<string, string>) {
  const dir = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "flow-home-badge-")),
  );
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), content, "utf8");
  }
  workspace.workspaceFolders = [
    { uri: { fsPath: dir }, name: "vault", index: 0 },
  ];
  docsMock.mockImplementation(() =>
    Object.keys(files).map((rel) => ({
      id: rel.length,
      path: rel,
      title: rel,
    })),
  );
  contextsMock.mockReturnValue([{ workspacePath: dir, db: {} }]);
  return dir;
}

afterEach(() => {
  workspace.workspaceFolders = undefined;
  contextsMock.mockReset();
  registrationMock.mockReset();
  docsMock.mockReset();
});

describe("readPipelineData direct frontmatter", () => {
  it("reads status and owner from disk even when the properties table is empty", () => {
    const dir = setupVault({
      "a.md": "---\ntitle: A\nstatus: Blocked\nowner: Alex\n---\n\nBody\n",
      "b.md": "---\ntitle: B\n---\n\nNo status here.\n",
      "c.md": "# Plain\n\nNo frontmatter.\n%% Sam: check this %%\n",
    });
    try {
      const data = readPipelineData(dir, {} as never);
      expect(data.docs).toEqual([
        expect.objectContaining({
          path: "a.md",
          status: "Blocked",
          owner: "Alex",
          hasFrontmatter: true,
        }),
        expect.objectContaining({
          path: "b.md",
          status: null,
          hasFrontmatter: true,
        }),
        expect.objectContaining({
          path: "c.md",
          status: null,
          hasFrontmatter: false,
        }),
      ]);
      expect(data.comments).toEqual([{ file: "c.md", count: 1 }]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("reflects a status write immediately on the next read", () => {
    const dir = setupVault({
      "a.md": "---\ntitle: A\nstatus: In progress\nowner: Alex\n---\n\nBody\n",
    });
    try {
      const store = createHomeStatusStore(dir);
      const file = path.join(dir, "a.md");
      expect(store.write("a.md", "Done", fs.statSync(file).mtimeMs).ok).toBe(
        true,
      );
      const data = readPipelineData(dir, {} as never);
      expect(data.docs[0]).toMatchObject({
        path: "a.md",
        status: "Done",
        owner: "Alex",
      });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("readHomeBadge tier-1 hidden refresh", () => {
  it("counts unresolved comment files and broken-link files only and clears at zero", async () => {
    const dir = setupVault({
      "a.md": "---\nstatus: Done\n---\n\n%% Alex: fix this %%\n",
      "b.md": "---\nstatus: Done\n---\n\nPlain note.\n",
      "c.md": "Link [[Gone]].\n",
    });
    try {
      registrationMock.mockReturnValue({
        store: {
          visibleIssues: [
            {
              workspacePath: dir,
              file: "c.md",
              kind: "broken",
              target: "Gone",
            },
            {
              workspacePath: dir,
              file: "c.md",
              kind: "ambiguous",
              target: "Dup",
            },
            {
              workspacePath: dir,
              file: "c.md",
              kind: "broken",
              target: "tbd",
            },
          ],
        },
        deps: {},
      });
      expect(await readHomeBadge()).toEqual({
        count: 2,
        tooltip: "2 Inbox items need attention",
      });

      fs.writeFileSync(path.join(dir, "a.md"), "---\nstatus: Done\n---\n");
      registrationMock.mockReturnValue({
        store: { visibleIssues: [] },
        deps: {},
      });
      expect(await readHomeBadge()).toEqual({ count: 0 });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("measures hidden refresh CPU on a 500-doc vault", async () => {
    const files: Record<string, string> = {};
    for (let i = 0; i < 500; i++) {
      files[`docs/note-${i}.md`] =
        i < 2
          ? `---\nstatus: In progress\n---\n\n%% Alex: review ${i} %%\n`
          : `---\nstatus: Done\n---\n\n# Note ${i}\n`;
    }
    const dir = setupVault(files);
    try {
      registrationMock.mockReturnValue({
        store: {
          visibleIssues: [
            {
              workspacePath: dir,
              file: "docs/note-3.md",
              kind: "broken",
              target: "X",
            },
          ],
        },
        deps: {},
      });
      const runs = 50;
      const start = process.cpuUsage();
      for (let i = 0; i < runs; i++) {
        const badge = await readHomeBadge();
        expect(badge.count).toBe(3);
      }
      const used = process.cpuUsage(start);
      const avgMs = (used.user + used.system) / 1000 / runs;
      const evidenceDir = process.env.FLOW_EVIDENCE_DIR;
      if (evidenceDir) {
        fs.mkdirSync(evidenceDir, { recursive: true });
        fs.writeFileSync(
          path.join(evidenceDir, "hidden-refresh-cpu.md"),
          [
            "# Hidden refresh CPU measurement (spec 267)",
            "",
            `- Vault: 500 Markdown docs (2 with unresolved comments, 1 broken-link file).`,
            `- Path: \`readHomeBadge()\` only (mtime+size comment cache, no snapshot, no sources build).`,
            `- Runs: ${runs}; CPU average: ${avgMs.toFixed(3)} ms per hidden refresh (${(used.user / 1000).toFixed(1)} ms user, ${(used.system / 1000).toFixed(1)} ms system total).`,
            `- Measured: ${new Date().toISOString()}`,
            "",
          ].join("\n"),
        );
      }
      expect(avgMs).toBeLessThan(50);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
