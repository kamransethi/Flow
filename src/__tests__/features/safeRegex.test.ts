import { compileSafeUserRegex } from "../../webview/utils/safeRegex";

describe("compileSafeUserRegex", () => {
  it("returns ok:true for a valid literal pattern", () => {
    const result = compileSafeUserRegex("hello", "g");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.regex.flags).toContain("g");
    }
  });

  it("returns ok:true for a valid regex pattern", () => {
    const result = compileSafeUserRegex("\\d+", "gi");
    expect(result.ok).toBe(true);
  });

  it("returns ok:false for an invalid regex pattern", () => {
    const result = compileSafeUserRegex("[unclosed", "g");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBeTruthy();
    }
  });

  it("returns ok:false for a catastrophically backtracking pattern", () => {
    // (a+)+ on a long string of 'a's followed by a non-matching char
    // triggers exponential backtracking
    const result = compileSafeUserRegex("(a+)+b", "g");
    expect(result.ok).toBe(false);
  });

  it("rejects other nested quantifiers and repeated alternations", () => {
    for (const pattern of ["(a*)*", "(?:a+)+", "((a+))+", "(a|aa)+"]) {
      expect(compileSafeUserRegex(pattern, "g").ok).toBe(false);
    }
  });

  it("allows ordinary grouped and quantified patterns", () => {
    for (const pattern of ["(hello)+", "(?:ab){2,4}", "a+?", "\\d+", "[a+]+"]) {
      expect(compileSafeUserRegex(pattern, "g").ok).toBe(true);
    }
  });

  it("returns ok:true and resets lastIndex for global regex", () => {
    const result = compileSafeUserRegex("a", "g");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.regex.lastIndex).toBe(0);
    }
  });

  it("defaults flags to 'g' when not provided", () => {
    const result = compileSafeUserRegex("test");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.regex.flags).toContain("g");
    }
  });
});
