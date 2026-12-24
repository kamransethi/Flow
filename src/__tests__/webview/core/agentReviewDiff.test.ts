/**
 * Spec 142, AC 1 and 2: pure top-level block diff of a snapshot against the
 * externally written Markdown.
 *
 * Contract the implementation must expose from
 * src/webview/core/agentReviewDiff.ts:
 *   diffBlocks(snapshotMd, nextMd): ReviewChange[]
 *   ReviewChange = {
 *     kind: "added" | "removed" | "changed";
 *     before: string | null;   // snapshot block Markdown (null when added)
 *     after: string | null;    // new block Markdown (null when removed)
 *     segments?: { type: "kept" | "removed" | "added"; text: string }[]; // changed only
 *   }
 * Unchanged blocks are not reported. Changes are in document order.
 */
import { diffBlocks, diffWords } from "../../../webview/core/agentReviewDiff";

describe("diffBlocks (AC 1)", () => {
  it("reports nothing for identical input", () => {
    const md = "# Title\n\nOne.\n\nTwo.\n";
    expect(diffBlocks(md, md)).toEqual([]);
  });

  it("ignores differences in blank lines between blocks", () => {
    expect(diffBlocks("One.\n\nTwo.\n", "One.\n\n\n\nTwo.\n")).toEqual([]);
  });

  it("reports an edited paragraph as one changed block", () => {
    const out = diffBlocks(
      "# T\n\nGraph opens fast.\n\nEnd.\n",
      "# T\n\nGraph opens 3x faster.\n\nEnd.\n",
    );
    expect(out).toHaveLength(1);
    expect(out[0].kind).toBe("changed");
    expect(out[0].before).toBe("Graph opens fast.");
    expect(out[0].after).toBe("Graph opens 3x faster.");
  });

  it("reports an inserted paragraph as added", () => {
    const out = diffBlocks("A.\n\nC.\n", "A.\n\nB.\n\nC.\n");
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ kind: "added", before: null, after: "B." });
  });

  it("reports a deleted paragraph as removed", () => {
    const out = diffBlocks("A.\n\nB.\n\nC.\n", "A.\n\nC.\n");
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      kind: "removed",
      before: "B.",
      after: null,
    });
  });

  it("reports a moved paragraph as removed plus added, never changed", () => {
    const out = diffBlocks(
      "Alpha paragraph here.\n\nBeta paragraph there.\n\nGamma paragraph everywhere.\n",
      "Beta paragraph there.\n\nGamma paragraph everywhere.\n\nAlpha paragraph here.\n",
    );
    expect(out.map((c) => c.kind).sort()).toEqual(["added", "removed"]);
  });

  it("treats a fenced code block as a single block", () => {
    const before = "Intro.\n\n```ts\nconst a = 1;\n\nconst b = 2;\n```\n";
    const after = "Intro.\n\n```ts\nconst a = 1;\n\nconst b = 3;\n```\n";
    const out = diffBlocks(before, after);
    expect(out).toHaveLength(1);
    expect(out[0].kind).toBe("changed");
  });

  it("handles an empty snapshot and an empty result", () => {
    expect(diffBlocks("", "A.\n\nB.\n").map((c) => c.kind)).toEqual([
      "added",
      "added",
    ]);
    expect(diffBlocks("A.\n\nB.\n", "").map((c) => c.kind)).toEqual([
      "removed",
      "removed",
    ]);
  });

  it("returns changes in document order", () => {
    const out = diffBlocks("A.\n\nB.\n\nC.\n", "A2.\n\nB.\n\nC2.\n");
    expect(out.map((c) => c.after)).toEqual(["A2.", "C2."]);
  });
});

describe("diffBlocks word-level segments (AC 2)", () => {
  it("carries kept, removed and added segments for a changed block", () => {
    const [c] = diffBlocks(
      "Graph opens fast today.\n",
      "Graph opens 3x faster today.\n",
    );
    expect(c.kind).toBe("changed");
    const segs = c.segments ?? [];
    expect(
      segs.some((s) => s.type === "kept" && s.text.includes("Graph")),
    ).toBe(true);
    expect(
      segs.some((s) => s.type === "removed" && s.text.includes("fast")),
    ).toBe(true);
    expect(segs.some((s) => s.type === "added" && s.text.includes("3x"))).toBe(
      true,
    );
  });

  it("segments reconstruct both sides exactly", () => {
    const [c] = diffBlocks("The quick brown fox.\n", "The slow brown dog.\n");
    const segs = c.segments ?? [];
    expect(segs.length).toBeGreaterThan(0);
    const beforeText = segs
      .filter((s) => s.type !== "added")
      .map((s) => s.text)
      .join("");
    const afterText = segs
      .filter((s) => s.type !== "removed")
      .map((s) => s.text)
      .join("");
    expect(beforeText).toBe("The quick brown fox.");
    expect(afterText).toBe("The slow brown dog.");
  });

  it("has no segments on added or removed blocks", () => {
    const [a] = diffBlocks("", "New.\n");
    const [r] = diffBlocks("Old.\n", "");
    expect(a.segments ?? []).toEqual([]);
    expect(r.segments ?? []).toEqual([]);
  });
});

describe("diffWords bounds", () => {
  const rebuild = (segs: ReturnType<typeof diffWords>) => ({
    before: segs
      .filter((s) => s.type !== "added")
      .map((s) => s.text)
      .join(""),
    after: segs
      .filter((s) => s.type !== "removed")
      .map((s) => s.text)
      .join(""),
  });

  it("stays fast on two ~40k-token texts and still rebuilds both inputs", () => {
    const mid = Array.from({ length: 20000 }, (_, i) => `w${i} `).join("");
    const before = `alpha one ${mid}omega`;
    const after = `beta two three ${mid.split("").reverse().join("")}psi`;
    const t = Date.now();
    const segs = diffWords(before, after);
    expect(Date.now() - t).toBeLessThan(500);
    expect(rebuild(segs)).toEqual({ before, after });
  });

  it("keeps word-level segments for a small diff", () => {
    expect(diffWords("a b c", "a x c")).toEqual([
      { type: "kept", text: "a " },
      { type: "removed", text: "b" },
      { type: "added", text: "x" },
      { type: "kept", text: " c" },
    ]);
  });
});
