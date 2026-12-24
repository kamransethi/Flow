/** @jest-environment node */

import {
  LINT_RULES,
  SYNTAX_FEATURES,
  getLintRule,
} from "../../../services/markdownSyntax/syntaxRegistry";
import { parseIconId, parseIconShortcode } from "../../../shared/iconRef";

describe("syntaxRegistry", () => {
  it("defines rules FM001..FM010 exactly once each", () => {
    expect(LINT_RULES.map((r) => r.code)).toEqual([
      "FM001",
      "FM002",
      "FM003",
      "FM004",
      "FM005",
      "FM006",
      "FM007",
      "FM008",
      "FM009",
      "FM010",
    ]);
    for (const rule of LINT_RULES) {
      expect(rule.title.trim()).not.toBe("");
      expect(rule.fix.trim()).not.toBe("");
      expect(rule.fix).not.toContain("\n");
      expect(getLintRule(rule.code)).toBe(rule);
    }
  });

  it("has unique feature ids", () => {
    const ids = SYNTAX_FEATURES.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("references only existing rule codes", () => {
    const known = new Set(LINT_RULES.map((r) => r.code));
    for (const feature of SYNTAX_FEATURES) {
      for (const code of feature.ruleCodes) {
        expect(known.has(code)).toBe(true);
      }
    }
  });

  it("gives every hand-writable feature a non-empty example and guidance", () => {
    for (const feature of SYNTAX_FEATURES) {
      expect(feature.name.trim()).not.toBe("");
      expect(feature.syntax.trim()).not.toBe("");
      expect(feature.whenToUse.trim()).not.toBe("");
      if (feature.handWritable) {
        expect(feature.example.trim()).not.toBe("");
      } else {
        expect(feature.example).toBe("");
      }
    }
  });

  it("covers the features required by FR-004", () => {
    const ids = SYNTAX_FEATURES.map((f) => f.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        "highlight",
        "text-color",
        "table-line-breaks",
        "panels",
        "image-size",
        "alerts",
        "wikilinks",
        "embeds",
        "html-comments",
        "toc",
        "task-lists",
        "frontmatter",
        "mermaid",
        "spreadsheet",
        "bpmn",
        "drawing",
      ]),
    );
    const notHandWritable = SYNTAX_FEATURES.filter((f) => !f.handWritable).map(
      (f) => f.id,
    );
    expect(notHandWritable.sort()).toEqual([
      "bpmn",
      "dmn",
      "drawing",
      "form",
      "spreadsheet",
    ]);
  });

  describe("GitHub fallback", () => {
    const fallbackOf = (id: string) =>
      SYNTAX_FEATURES.find((f) => f.id === id)?.githubFallback;

    it("describes what GitHub shows for every Flow-only block", () => {
      for (const feature of SYNTAX_FEATURES.filter((f) => !f.handWritable)) {
        expect(feature.githubFallback?.trim()).toBeTruthy();
      }
    });

    it("marks the hand-writable features GitHub can't render", () => {
      for (const id of ["text-color", "panels", "wikilinks", "embeds", "toc"]) {
        expect(fallbackOf(id)?.trim()).toBeTruthy();
      }
    });

    it("leaves features GitHub renders without a fallback", () => {
      for (const id of [
        "highlight",
        "table-line-breaks",
        "image-size",
        "alerts",
        "html-comments",
        "task-lists",
        "mermaid",
      ]) {
        expect(fallbackOf(id)).toBeNull();
      }
    });

    it("keeps each fallback to one line", () => {
      for (const feature of SYNTAX_FEATURES) {
        expect(feature.githubFallback ?? "").not.toContain("\n");
      }
    });
  });

  it("documents both the inline and the linked-file form of a drawing", () => {
    const drawing = SYNTAX_FEATURES.find((f) => f.id === "drawing");
    expect(drawing?.name).toContain("Excalidraw");
    expect(drawing?.syntax).toContain("```drawing");
    expect(drawing?.syntax).toContain(".excalidraw");
  });

  it("documents the spreadsheet fence and its sidecar file types", () => {
    const sheet = SYNTAX_FEATURES.find((f) => f.id === "spreadsheet");
    expect(sheet?.syntax).toContain("```spreadsheet");
    expect(sheet?.syntax).toContain("path:");
    expect(sheet?.syntax).toContain(".xlsx");
  });

  describe("panels entry (spec 121, FR-031)", () => {
    const panels = SYNTAX_FEATURES.find((f) => f.id === "panels");

    it("applies the unknown panel icon rule", () => {
      expect(panels?.ruleCodes).toEqual(["FM003", "FM005", "FM010"]);
    });

    it("documents the codicon and icon-set shortcode forms and Phosphor weights", () => {
      const text = `${panels?.syntax ?? ""} ${panels?.whenToUse ?? ""}`;
      expect(text).toContain(":icon-name:<br>Title<br>Body");
      expect(text).toContain(":icon[ph:rocket]:");
      expect(text).toContain(":icon[fa6-solid:house]:");
      for (const suffix of ["-thin", "-light", "-bold", "-fill", "-duotone"]) {
        expect(text).toContain(suffix);
      }
    });

    it("uses only well-formed icon shortcodes of both forms in its example", () => {
      const firstLines = (panels?.example ?? "")
        .split("\n")
        .filter((l) => l.startsWith("|") && !l.includes("---"))
        .flatMap((l) => l.split("|").slice(1, -1))
        .map((cell) => cell.trim().split("<br>")[0]);
      const refs = firstLines.map((s) => parseIconShortcode(s));
      expect(refs.every((r) => r !== null)).toBe(true);
      expect(refs.map((r) => r?.set)).toEqual(
        expect.arrayContaining(["codicon", "ph"]),
      );
    });
  });

  describe("FM010 covers panels and frontmatter icons", () => {
    const rule = getLintRule("FM010");

    it("is titled for any icon, not just panels", () => {
      expect(rule.title).toBe("Unknown icon");
    });

    it("names a known example of both the panel and the frontmatter form", () => {
      expect(rule.fix).toContain(":icon[ph:rocket]:");
      expect(rule.fix).toContain("icon: ph:rocket");
    });
  });

  describe("frontmatter entry (spec 121, frontmatter icons)", () => {
    const frontmatter = SYNTAX_FEATURES.find((f) => f.id === "frontmatter");

    it("applies the unknown icon rule", () => {
      expect(frontmatter?.ruleCodes).toEqual(["FM010"]);
    });

    it("documents the icon key in both id forms", () => {
      const text = `${frontmatter?.syntax ?? ""} ${frontmatter?.whenToUse ?? ""}`;
      expect(text).toContain("icon: rocket");
      expect(text).toContain("icon: ph:rocket");
      expect(text).toContain("fa6-solid:house");
    });

    it("uses a well-formed icon id in its example", () => {
      const iconLine = (frontmatter?.example ?? "")
        .split("\n")
        .find((l) => l.startsWith("icon:"));
      expect(
        parseIconId(iconLine?.slice("icon:".length).trim() ?? ""),
      ).not.toBeNull();
    });
  });
});
