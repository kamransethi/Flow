import type {
  LinkFixCandidate,
  LinkIssue,
} from "../../../core/graph/linkHealthModel";
import {
  appendLinkText,
  describeFixAll,
  fixAllSingleCandidate,
  type FixAllPorts,
} from "../../../features/home/homeLinkActions";

const issue = (file: string): LinkIssue => ({
  workspacePath: "/ws",
  file,
  line: 1,
  target: "t",
  text: "",
  linkType: "wikilink",
  kind: "broken",
  reason: "unresolved-wikilink",
  candidates: [],
});
const cand = (relPath: string): LinkFixCandidate => ({ kind: "path", relPath });

describe("fixAllSingleCandidate", () => {
  it("fixes single-candidate links and counts the rest", async () => {
    const byFile: Record<string, LinkFixCandidate[]> = {
      "one.md": [cand("x.md")],
      "many.md": [cand("x.md"), cand("y.md")],
      "none.md": [],
      "skip.md": [cand("x.md")],
      "moved.md": [cand("x.md")],
    };
    const apply = jest.fn(async (i: LinkIssue) => i.file !== "moved.md");
    const ports: FixAllPorts = {
      candidates: async (i) => byFile[i.file],
      isIgnored: (f) => f === "skip.md",
      apply,
    };
    const result = await fixAllSingleCandidate(
      Object.keys(byFile).map(issue),
      ports,
    );
    expect(result).toEqual({ fixed: 1, needChoice: 1, unfixable: 3 });
    expect(apply.mock.calls.map((c) => c[0].file)).toEqual([
      "one.md",
      "moved.md",
    ]);
  });

  it("describes the result", () => {
    expect(describeFixAll({ fixed: 2, needChoice: 0, unfixable: 0 })).toBe(
      "Fixed 2 links",
    );
    expect(describeFixAll({ fixed: 1, needChoice: 2, unfixable: 1 })).toBe(
      "Fixed 1 link. 2 need a choice, 1 could not be fixed.",
    );
  });
});

describe("appendLinkText", () => {
  it("adds the link on its own line", () => {
    expect(appendLinkText("", "b")).toBe("[[b]]\n");
    expect(appendLinkText("text\n", "b")).toBe("text\n\n[[b]]\n");
    expect(appendLinkText("text", "folder/b")).toBe("text\n\n[[folder/b]]\n");
  });
});
