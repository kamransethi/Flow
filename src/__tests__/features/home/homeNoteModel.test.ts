import {
  buildNoteModel,
  type NoteLink,
  type NoteModelInput,
} from "../../../features/home/homeNoteModel";
import { createActionRegistry } from "../../../features/home/homeRows";
import type { LinkIssue } from "../../../core/graph/linkHealthModel";
import type { WritingStatus } from "../../../services/flowStatusState";

const WS = "/ws";
const link = (path: string, weight = 1): NoteLink => ({
  workspacePath: WS,
  path,
  title: path.replace(/\.md$/, ""),
  weight,
});

const writing: WritingStatus = {
  note: { fileName: "a.md", words: 120, characters: 700, readingTime: 1 },
  spellCheckEnabled: true,
  spellCheckLanguage: "en-US",
  userDictionaryCount: 2,
  markdownValidationEnabled: true,
  markdownProblems: 0,
  skill: "current",
  skillName: "flow-markdown",
  skillLabel: "Markdown skill",
};

const issue = (target: string, over: Partial<LinkIssue> = {}): LinkIssue => ({
  workspacePath: WS,
  file: "a.md",
  line: 3,
  target,
  text: "",
  linkType: "wikilink",
  kind: "broken",
  reason: "unresolved-wikilink",
  candidates: [],
  ...over,
});

function input(over: Partial<NoteModelInput> = {}): NoteModelInput {
  return {
    kind: "note",
    note: { ...link("a.md"), folder: "", tags: ["x"] },
    graphKind: "ok",
    backlinks: [],
    outgoing: [],
    taggedNotes: [],
    issues: [],
    writing,
    ignored: false,
    ...over,
  };
}

const build = (i: NoteModelInput) => {
  const registry = createActionRegistry();
  return { model: buildNoteModel(i, registry), registry };
};

describe("buildNoteModel", () => {
  it("lists backlinks, outgoing links, problems and placeholders", () => {
    const { model, registry } = build(
      input({
        backlinks: [link("b.md")],
        outgoing: [
          { target: "c", ref: link("c.md") },
          { target: "gone", ref: null },
        ],
        issues: [issue("gone"), issue("tbd", { line: 5 })],
      }),
    );
    expect(model.linkedFrom.map((n) => n.path)).toEqual(["b.md"]);
    expect(model.linksTo.map((n) => n.path)).toEqual(["c.md", "gone"]);
    expect(model.linksTo.find((n) => n.path === "gone")?.broken).toBe(true);
    expect(model.problems).toHaveLength(1);
    expect(model.problems[0].target).toBe("[[gone]]");
    expect(model.placeholders).toEqual([{ target: "tbd", line: 5 }]);
    expect(model.problemCount).toBe(1);
    expect(registry.get(model.problems[0].fixActionId)?.command).toBe(
      "flow.linkHealth.fixLink",
    );
    expect(registry.get(model.repairAllActionId as string)?.command).toBe(
      "flow.fixCurrentFileLinks",
    );
  });

  it("keeps 12 neighbours, most linked first, and the full total", () => {
    const backlinks = Array.from({ length: 15 }, (_, i) =>
      link(`n${String(i).padStart(2, "0")}.md`, i === 14 ? 9 : 1),
    );
    const { model } = build(input({ backlinks }));
    expect(model.graph?.neighbours).toHaveLength(12);
    expect(model.graph?.total).toBe(15);
    expect(model.graph?.neighbours[0].path).toBe("n14.md");
  });

  it("marks a note that links both ways", () => {
    const { model } = build(
      input({
        backlinks: [link("b.md")],
        outgoing: [{ target: "b", ref: link("b.md") }],
      }),
    );
    expect(model.graph?.neighbours[0]).toMatchObject({
      direction: "both",
      weight: 2,
    });
  });

  it("relates notes that share a tag, are unlinked and are not the note", () => {
    const { model } = build(
      input({
        backlinks: [link("b.md")],
        outgoing: [{ target: "c", ref: link("c.md") }],
        taggedNotes: [
          { ...link("a.md"), tags: ["x"] },
          { ...link("b.md"), tags: ["x"] },
          { ...link("c.md"), tags: ["x"] },
          { ...link("d.md"), tags: ["x", "y"] },
          { ...link("e.md"), tags: ["z"] },
        ],
      }),
    );
    expect(model.related.map((n) => n.path)).toEqual(["d.md"]);
    expect(model.related[0].linkPath).toBe("d");
  });

  it("passes selected words through", () => {
    const { model } = build(
      input({
        writing: {
          ...writing,
          note: { ...(writing.note as object), selectedWords: 7 } as never,
        },
      }),
    );
    expect(model.selectedWords).toBe(7);
    expect(model.words).toBe(120);
  });

  it("reports an ignored file without problems", () => {
    const { model } = build(input({ ignored: true, issues: [issue("gone")] }));
    expect(model.ignored).toBe(true);
    expect(model.problems).toEqual([]);
    expect(model.problemCount).toBe(0);
  });

  it.each(["none", "outside", "noFolder"] as const)(
    "handles kind %s",
    (kind) => {
      const { model } = build(input({ kind, note: undefined }));
      expect(model.kind).toBe(kind);
      expect(model.graph).toBeUndefined();
      expect(model.toggles.spell.label).toBe("Spell check");
    },
  );

  it("reports the index as off", () => {
    expect(build(input({ graphKind: "off" })).model.graph?.kind).toBe("off");
  });
});
