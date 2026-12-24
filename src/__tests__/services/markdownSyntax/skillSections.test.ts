/**
 * Spec 159: generated blocks of the bundled skills. The parity test is the
 * gate that keeps `skills/*\/SKILL.md` in step with `syntaxRegistry`.
 */
import * as fs from "fs";
import * as path from "path";
import {
  fillGeneratedSections,
  SKILL_SECTION_GENERATORS,
  stripSectionMarkers,
} from "../../../services/markdownSyntax/skillSections";
import { REPO_SKILLS_DIR } from "../../helpers/repoSkills";

describe("committed generated blocks", () => {
  it.each(Object.keys(SKILL_SECTION_GENERATORS))(
    "skills/%s/SKILL.md matches its generators (run npm run generate:skills)",
    (name) => {
      const source = fs.readFileSync(
        path.join(REPO_SKILLS_DIR, name, "SKILL.md"),
        "utf8",
      );
      expect(
        fillGeneratedSections(source, SKILL_SECTION_GENERATORS[name]),
      ).toBe(source);
    },
  );
});

describe("fillGeneratedSections", () => {
  const gens = { a: () => "new A", b: () => "B1\nB2" };
  const source = [
    "intro",
    "<!-- BEGIN GENERATED a: note -->",
    "old A",
    "<!-- END GENERATED a -->",
    "middle",
    "<!-- BEGIN GENERATED b -->",
    "<!-- END GENERATED b -->",
    "",
  ].join("\n");

  it("rewrites only the text between markers, and is idempotent", () => {
    const filled = fillGeneratedSections(source, gens);
    expect(filled).toBe(
      [
        "intro",
        "<!-- BEGIN GENERATED a: note -->",
        "new A",
        "<!-- END GENERATED a -->",
        "middle",
        "<!-- BEGIN GENERATED b -->",
        "B1",
        "B2",
        "<!-- END GENERATED b -->",
        "",
      ].join("\n"),
    );
    expect(fillGeneratedSections(filled, gens)).toBe(filled);
  });

  it("normalizes CRLF input", () => {
    expect(fillGeneratedSections(source.replace(/\n/g, "\r\n"), gens)).toBe(
      fillGeneratedSections(source, gens),
    );
  });

  it.each([
    [
      "an unknown block",
      "<!-- BEGIN GENERATED zz -->\n<!-- END GENERATED zz -->",
      "Unknown generated block",
    ],
    ["an unclosed block", "<!-- BEGIN GENERATED a -->\nx", "never closed"],
    ["a stray end", "<!-- END GENERATED a -->", "without a BEGIN"],
    [
      "a mismatched end",
      "<!-- BEGIN GENERATED a -->\n<!-- END GENERATED b -->",
      'closes block "a"',
    ],
    [
      "a nested begin",
      "<!-- BEGIN GENERATED a -->\n<!-- BEGIN GENERATED b -->",
      'inside block "a"',
    ],
    [
      "a missing block",
      "<!-- BEGIN GENERATED a -->\n<!-- END GENERATED a -->",
      "Missing generated block(s): b",
    ],
  ])("throws on %s", (_label, text, message) => {
    expect(() => fillGeneratedSections(text, gens)).toThrow(message);
  });
});

describe("stripSectionMarkers", () => {
  it("drops marker lines and keeps their content", () => {
    expect(
      stripSectionMarkers(
        "x\n<!-- BEGIN GENERATED a: note -->\ny\n<!-- END GENERATED a -->\nz",
      ),
    ).toBe("x\ny\nz");
  });

  it("keeps ordinary HTML comments", () => {
    expect(stripSectionMarkers("<!-- TODO -->\n")).toBe("<!-- TODO -->\n");
  });
});
