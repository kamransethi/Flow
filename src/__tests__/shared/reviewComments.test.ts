import {
  buildReviewHandoffPrompt,
  formatReviewComment,
  listReviewComments,
  maskObsidianComments,
  parseObsidianComments,
  validateReviewComment,
  ReviewCommentValidationError,
} from "../../shared/reviewComments";

describe("reviewComments parser (spec 203)", () => {
  it("E1: ignores %% inside an ofk fence", () => {
    const content = "```ofk\n%% ofk 1\n```\n";
    expect(parseObsidianComments(content)).toEqual([]);
  });

  it("E2: ignores %% inside inline code", () => {
    expect(parseObsidianComments("Use `%% x %%` here")).toEqual([]);
  });

  it("E3: unclosed %% stays literal", () => {
    expect(parseObsidianComments("a %% no close")).toEqual([]);
  });

  it("E4: empty body is a plain comment, not a review", () => {
    const all = parseObsidianComments("x %% %% y");
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ kind: "inline", author: null, text: null });
    expect(listReviewComments("x %% %% y")).toEqual([]);
  });

  it("E5: no colon is a plain comment", () => {
    expect(listReviewComments("%% TODO %%")).toEqual([]);
    expect(parseObsidianComments("%% TODO %%")).toHaveLength(1);
  });

  it("E6: first colon splits author and text", () => {
    const [c] = listReviewComments("See %% Dana: Note: check %% here");
    expect(c).toMatchObject({
      author: "Dana",
      text: "Note: check",
      raw: "%% Dana: Note: check %%",
      line: 1,
      kind: "inline",
    });
  });

  it("E7: empty author is a plain comment", () => {
    expect(listReviewComments("%% : text %%")).toEqual([]);
  });

  it("E8: several inline comments on one line", () => {
    const list = listReviewComments("%% A: x %% %% B: y %%");
    expect(list.map((c) => [c.author, c.text])).toEqual([
      ["A", "x"],
      ["B", "y"],
    ]);
  });

  it("E9: CRLF file keeps line structure when masked", () => {
    const content = "line one\r\n%% Dana: check %%\r\nline two\r\n";
    const [c] = listReviewComments(content);
    expect(c).toMatchObject({ line: 2, author: "Dana", text: "check" });
    const masked = maskObsidianComments(content);
    expect(masked.length).toBe(content.length);
    expect(masked.split("\r\n")).toHaveLength(content.split("\r\n").length);
    expect(masked).not.toContain("Dana");
    expect(masked.split("\n")[0]).toBe("line one\r");
  });

  it("E10: three-percent runs are literal", () => {
    expect(parseObsidianComments("%%% x %%%")).toEqual([]);
  });

  it("E4 standalone empty body is reported as block kind", () => {
    const all = parseObsidianComments("%% %%");
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ kind: "block", author: null, text: null });
  });

  it("E11: block comment with review on first line", () => {
    const content = "%%\nDana: first line\nsecond line\n%%\n";
    const [c] = listReviewComments(content);
    expect(c).toMatchObject({
      kind: "block",
      author: "Dana",
      text: "first line\nsecond line",
      line: 1,
    });
    expect(c.raw).toBe("%%\nDana: first line\nsecond line\n%%");
  });

  it("E12: block opening with no closing line is literal", () => {
    expect(parseObsidianComments("%%\nbody\n")).toEqual([]);
  });

  it("E13: inline open closed on next line is literal", () => {
    expect(parseObsidianComments("%% A: x\n%%")).toEqual([]);
  });

  it("E14: frontmatter is untouched", () => {
    const content = "---\nnote: '%% A: x %%'\n---\nbody\n";
    expect(parseObsidianComments(content)).toEqual([]);
  });

  it("E15: inline comment in a heading is parsed", () => {
    const [c] = listReviewComments("## Title %% A: hi %%");
    expect(c).toMatchObject({ kind: "inline", author: "A", text: "hi" });
  });

  it("E16/E17: comments in table cells parse", () => {
    const content = "| A | B |\n| - | - |\n| x %% A: cell %% | y |\n";
    const [c] = listReviewComments(content);
    expect(c).toMatchObject({ kind: "inline", author: "A", text: "cell" });
  });

  it("E18: single percents are ordinary text", () => {
    expect(parseObsidianComments("50% off, 100%")).toEqual([]);
  });

  it("E19: paired %% inside wikilink syntax still pairs", () => {
    expect(parseObsidianComments("[[a %% b]]")).toEqual([]);
    const list = parseObsidianComments("[[a %% b %%]]");
    expect(list).toHaveLength(1);
    expect(list[0].author).toBeNull();
  });

  it("E20: indented %% line is not a block comment opener", () => {
    expect(parseObsidianComments("  %%\nDana: x\n  %%")).toEqual([]);
  });

  it("E21: unicode author and text", () => {
    const [c] = listReviewComments("%% Ünïcødé 🚀: check ✅ %%");
    expect(c).toMatchObject({ author: "Ünïcødé 🚀", text: "check ✅" });
  });

  it("E22: identical comments are distinct entries", () => {
    const list = listReviewComments("%% A: x %%\n\n%% A: x %%\n");
    expect(list).toHaveLength(2);
    expect(list.map((c) => c.line)).toEqual([1, 3]);
  });

  it("E23: masking hides links, tags and heading markup inside comments", () => {
    const content = "before %% A: [[link]] #tag # H %% after\n";
    const masked = maskObsidianComments(content);
    expect(masked).not.toMatch(/link|#tag|# H/);
    expect(masked).toContain("before");
    expect(masked).toContain("after");
  });

  it("E24: a document of only comments yields only comment ranges", () => {
    const content = "%% A: x %%";
    const [c] = listReviewComments(content);
    expect(c).toMatchObject({ kind: "block", author: "A", text: "x" });
  });

  it("standalone inline comment is reported as block kind", () => {
    const [c] = listReviewComments("  %% Dana: note %%  ");
    expect(c).toMatchObject({ kind: "block", author: "Dana", text: "note" });
  });

  it("multiple comments keep outer code blocks untouched", () => {
    const content = [
      "```js",
      "const a = '%% not %%';",
      "```",
      "%% A: one %% and %% B: two %%",
    ].join("\n");
    const list = listReviewComments(content);
    expect(list.map((c) => c.author)).toEqual(["A", "B"]);
    expect(list[0].line).toBe(4);
  });
});

describe("reviewComments canonical form and validation", () => {
  it("formats the canonical single-line form", () => {
    expect(formatReviewComment("Dana", "Confirm the date")).toBe(
      "%% Dana: Confirm the date %%",
    );
  });

  it("rejects empty, overly long, colon, newline and %% inputs", () => {
    expect(validateReviewComment("", "x").author).toBe("Author is required.");
    expect(validateReviewComment("A".repeat(81), "x").author).toMatch(/80/);
    expect(validateReviewComment("A:B", "x").author).toMatch(/colon/);
    expect(validateReviewComment("A", "x\ny").text).toMatch(/line break/);
    expect(validateReviewComment("A", "a %% b").text).toMatch(/%%/);
    expect(validateReviewComment("A", "x".repeat(2001)).text).toMatch(/2000/);
    expect(validateReviewComment("A", " ").text).toBe("Comment is required.");
    expect(() => formatReviewComment("A:B", "x")).toThrow(
      ReviewCommentValidationError,
    );
  });

  it("builds the fixed handoff prompt with the path substituted", () => {
    const prompt = buildReviewHandoffPrompt("notes/plan.md");
    expect(prompt).toBe(
      `Action the review comments in "notes/plan.md".

Review comments are Markdown annotations of the form %% Author: comment %%
inside this document. List them first: call flow_list_review_comments with
doc "notes/plan.md", or run \`flow comments notes/plan.md\`
in the workspace, or read the file. Then work through every comment:

- Edit the document so the comment's request is done.
- Delete a comment only when its request is fully addressed: remove the
  whole %% ... %% annotation and nothing else around it.
- Leave any comment you cannot fully address in place and explain why.
- Never edit code fences, and never touch an \`%% ofk 1\` marker: those are
  diagram sources, not comments.

Report each comment id (R1, R2, ...) with what you changed or why it stays.`,
    );
  });
});
