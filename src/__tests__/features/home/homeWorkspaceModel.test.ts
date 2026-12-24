import type { NoteLink } from "../../../features/home/homeNoteModel";
import { createActionRegistry } from "../../../features/home/homeRows";
import {
  buildWorkspaceModel,
  fileKey,
  type WorkspaceModelInput,
} from "../../../features/home/homeWorkspaceModel";
import type { LinkIssue } from "../../../core/graph/linkHealthModel";
import { issueKey } from "../../../core/graph/linkHealthModel";
import type { HomeProblem } from "../../../shared/payloads/homePayloads";

const WS = "/ws";
const note = (path: string): NoteLink => ({
  workspacePath: WS,
  path,
  title: path,
});

const issue = (
  file: string,
  line: number,
  target: string,
  over: Partial<LinkIssue> = {},
): LinkIssue => ({
  workspacePath: WS,
  file,
  line,
  target,
  text: "",
  linkType: "wikilink",
  kind: "broken",
  reason: "unresolved-wikilink",
  candidates: [],
  ...over,
});

function input(over: Partial<WorkspaceModelInput> = {}): WorkspaceModelInput {
  return {
    totals: { notes: 10, links: 20, orphans: 0 },
    scopeLabel: "Whole workspace",
    issues: [],
    backlinkCounts: {},
    orphans: [],
    recent: [],
    graph: {
      hasWorkspace: true,
      indexerEnabled: true,
      progress: { phase: "ready", indexDone: 3, indexTotal: 3 },
      noteCount: 3,
    },
    ...over,
  };
}

const build = (i: WorkspaceModelInput) => {
  const registry = createActionRegistry();
  return { model: buildWorkspaceModel(i, registry), registry };
};

describe("buildWorkspaceModel", () => {
  it("builds the Index rows and registers the scan and rebuild actions", () => {
    const { model, registry } = build(input());
    expect(model.index.rows.map((r) => r.label)).toContain("Open graph");
    expect(registry.get(model.index.quickScanActionId)?.command).toBe(
      "flow.knowledgeGraph.quickScan",
    );
    expect(registry.get(model.index.rebuildActionId)?.command).toBe(
      "flow.knowledgeGraph.rebuildIndex",
    );
  });

  it("groups broken, ambiguous, orphan and placeholder items", () => {
    const { model } = build(
      input({
        issues: [
          issue("a.md", 1, "x"),
          issue("a.md", 2, "y", {
            kind: "ambiguous",
            reason: "ambiguous-wikilink",
            candidates: ["p/y.md", "q/y.md"],
          }),
          issue("b.md", 4, "tbd"),
        ],
        orphans: [note("lonely.md")],
      }),
    );
    expect(model.groups.map((g) => [g.kind, g.count])).toEqual([
      ["broken", 1],
      ["ambiguous", 1],
      ["orphan", 1],
      ["placeholder", 1],
    ]);
  });

  it("orders broken links by impact, then file, then line", () => {
    const issues = [
      issue("a.md", 9, "x"),
      issue("a.md", 2, "x"),
      issue("b.md", 1, "x"),
      issue("c.md", 1, "x"),
    ];
    const { model } = build(
      input({
        issues,
        backlinkCounts: {
          [fileKey(WS, "c.md")]: 5,
          [fileKey(WS, "b.md")]: 1,
        },
      }),
    );
    const items = model.groups[0].items as (HomeProblem & { file: string })[];
    expect(items.map((i) => `${i.file}:${i.line}`)).toEqual([
      "c.md:1",
      "b.md:1",
      "a.md:2",
      "a.md:9",
    ]);
  });

  it("excludes placeholders from the attention count", () => {
    const { model } = build(
      input({
        issues: [issue("a.md", 1, "x"), issue("a.md", 2, "tbd")],
        orphans: [note("o.md")],
      }),
    );
    expect(model.attentionCount).toBe(2);
  });

  it("counts single-candidate issues as fixable", () => {
    const one = issue("a.md", 1, "x");
    const two = issue("a.md", 2, "y");
    const { model } = build(
      input({
        issues: [one, two],
        candidateCounts: { [issueKey(one)]: 1, [issueKey(two)]: 3 },
      }),
    );
    expect(model.groups[0].fixAllable).toBe(1);
  });

  it("caps recent notes at 8, keeping order", () => {
    const recent = Array.from({ length: 10 }, (_, i) => note(`n${i}.md`));
    const { model, registry } = build(input({ recent }));
    expect(model.recent.map((r) => r.path)).toEqual(
      recent.slice(0, 8).map((r) => r.path),
    );
    expect(registry.get(model.recent[0].actionId)).toEqual({
      command: "vscode.open",
      args: ["/ws/n0.md"],
    });
  });

  it("passes the scope label and wires the rescan action", () => {
    const { model, registry } = build(input({ scopeLabel: "docs" }));
    expect(model.scopeLabel).toBe("docs");
    expect(registry.get(model.rescanActionId)?.command).toBe(
      "flow.linkHealth.rescan",
    );
  });
});
