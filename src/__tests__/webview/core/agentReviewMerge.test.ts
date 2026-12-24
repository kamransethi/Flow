/**
 * Spec 142, AC 16: the pure three-way block merge behind "Review changes" and
 * "Revert agent change".
 */
import { mergeBlockLists } from "../../../webview/core/agentReviewDiff";

const eq = (a: string, b: string) => a === b;

/** Apply hunks: mine and theirs stretches in order; conflicts keep mine. */
function merged(base: string[], mine: string[], theirs: string[]) {
  const out: string[] = [];
  const conflicts: Array<{ mine: string[]; theirs: string[] }> = [];
  for (const h of mergeBlockLists(base, mine, theirs, eq)) {
    if (h.type === "mine") out.push(...mine.slice(h.from, h.to));
    else if (h.type === "theirs") out.push(...theirs.slice(h.from, h.to));
    else {
      out.push(...mine.slice(h.mine.from, h.mine.to));
      conflicts.push({
        mine: mine.slice(h.mine.from, h.mine.to),
        theirs: theirs.slice(h.theirs.from, h.theirs.to),
      });
    }
  }
  return { out, conflicts };
}

describe("mergeBlockLists", () => {
  it("keeps mine when only mine changed", () => {
    expect(merged(["a", "b"], ["a", "B"], ["a", "b"]).out).toEqual(["a", "B"]);
  });

  it("takes theirs when only theirs changed", () => {
    expect(merged(["a", "b"], ["a", "b"], ["a", "B", "c"]).out).toEqual([
      "a",
      "B",
      "c",
    ]);
  });

  it("combines edits to different blocks", () => {
    const r = merged(["a", "b", "c"], ["A", "b", "c"], ["a", "b", "C"]);
    expect(r.out).toEqual(["A", "b", "C"]);
    expect(r.conflicts).toEqual([]);
  });

  it("combines in-place edits next to each other block by block", () => {
    const r = merged(["a", "b", "c"], ["a", "B1", "c"], ["a", "b", "C2"]);
    expect(r.out).toEqual(["a", "B1", "C2"]);
    expect(r.conflicts).toEqual([]);
  });

  it("reports a conflict where both changed the same block", () => {
    const r = merged(["a", "b", "c"], ["a", "mine", "c"], ["a", "theirs", "c"]);
    expect(r.out).toEqual(["a", "mine", "c"]);
    expect(r.conflicts).toEqual([{ mine: ["mine"], theirs: ["theirs"] }]);
  });

  it("the same change on both sides is not a conflict", () => {
    const r = merged(["a"], ["b"], ["b"]);
    expect(r.out).toEqual(["b"]);
    expect(r.conflicts).toEqual([]);
  });

  it("applies a deletion by theirs", () => {
    expect(merged(["a", "b", "c"], ["a", "b", "c"], ["a", "c"]).out).toEqual([
      "a",
      "c",
    ]);
  });
});
