import {
  findEditorMatches,
  nextEditorFindIndex,
  clampEditorFindIndex,
  buildEditorFindReplacementChange,
  buildEditorFindReplacementChanges,
} from "../../webview/utils/editorFind";

const DOC = "Hello world. Hello again.";

describe("findEditorMatches", () => {
  it("returns empty matches for empty query", () => {
    const result = findEditorMatches(DOC, "", {
      caseSensitive: false,
      regex: false,
    });
    expect(result.matches).toHaveLength(0);
    expect(result.error).toBeNull();
  });

  it("finds case-insensitive literal matches", () => {
    const result = findEditorMatches(DOC, "hello", {
      caseSensitive: false,
      regex: false,
    });
    expect(result.matches).toHaveLength(2);
    expect(result.matches[0]).toEqual({ from: 0, to: 5 });
    expect(result.matches[1]).toEqual({ from: 13, to: 18 });
  });

  it("finds case-sensitive literal matches", () => {
    const result = findEditorMatches(DOC, "Hello", {
      caseSensitive: true,
      regex: false,
    });
    expect(result.matches).toHaveLength(2);
  });

  it("returns no matches when case-sensitive and case mismatches", () => {
    const result = findEditorMatches(DOC, "hello", {
      caseSensitive: true,
      regex: false,
    });
    expect(result.matches).toHaveLength(0);
  });

  it("finds regex matches", () => {
    const result = findEditorMatches(DOC, "Hello\\s\\w+", {
      caseSensitive: false,
      regex: true,
    });
    expect(result.matches).toHaveLength(2);
  });

  it("returns error for invalid regex", () => {
    const result = findEditorMatches(DOC, "[invalid", {
      caseSensitive: false,
      regex: true,
    });
    expect(result.matches).toHaveLength(0);
    expect(result.error).toBeTruthy();
  });

  it("does not infinite-loop on zero-length regex match", () => {
    const result = findEditorMatches("abc", "a*", {
      caseSensitive: false,
      regex: true,
    });
    // Should complete and return finite matches
    expect(result.matches.length).toBeGreaterThan(0);
  });
});

describe("nextEditorFindIndex", () => {
  it("returns -1 when total is 0", () => {
    expect(nextEditorFindIndex(0, 0)).toBe(-1);
  });

  it("increments and wraps around", () => {
    expect(nextEditorFindIndex(0, 3)).toBe(1);
    expect(nextEditorFindIndex(2, 3)).toBe(0);
  });
});

describe("clampEditorFindIndex", () => {
  it("returns -1 when total is 0", () => {
    expect(clampEditorFindIndex(5, 0)).toBe(-1);
  });

  it("clamps to valid range", () => {
    expect(clampEditorFindIndex(-1, 3)).toBe(0);
    expect(clampEditorFindIndex(10, 3)).toBe(2);
    expect(clampEditorFindIndex(1, 3)).toBe(1);
  });
});

describe("buildEditorFindReplacementChange", () => {
  it("returns a CM-compatible change object", () => {
    const match = { from: 0, to: 5 };
    const change = buildEditorFindReplacementChange(match, "Hi");
    expect(change).toEqual({ from: 0, to: 5, insert: "Hi" });
  });
});

describe("buildEditorFindReplacementChanges", () => {
  it("returns one change per match", () => {
    const matches = [
      { from: 0, to: 5 },
      { from: 13, to: 18 },
    ];
    const changes = buildEditorFindReplacementChanges(matches, "Hi");
    expect(changes).toHaveLength(2);
    expect(changes[0]).toEqual({ from: 0, to: 5, insert: "Hi" });
    expect(changes[1]).toEqual({ from: 13, to: 18, insert: "Hi" });
  });
});
