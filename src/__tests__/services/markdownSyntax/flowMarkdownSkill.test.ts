/** @jest-environment jsdom */

/**
 * The flow-markdown bundled skill (spec 120, spec 159): what a repository
 * receives from `skills/flow-markdown/`, its generated blocks and the claims
 * it makes about the save pipeline.
 */
import * as fs from "fs";
import * as path from "path";
import {
  LINT_RULES,
  SAVE_KEPT_NOTES,
  SAVE_NORMALISATIONS,
  SUPPORTED_NOTES,
  SYNTAX_FEATURES,
  UNSUPPORTED_NOTES,
} from "../../../services/markdownSyntax/syntaxRegistry";
import { getEditorMarkdownForSync } from "../../../webview/utils/markdownSerialization";
import { makeSyncEditor } from "../../helpers/syncSaveEditor";
import { lintMarkdown } from "../../../services/markdownSyntax/markdownLinter";
import {
  classifySkillText,
  loadRepoSkill,
  REPO_ROOT,
  renderRepoSkill,
} from "../../helpers/repoSkills";

function frontmatterOf(skill: string): string {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(skill);
  if (!match) throw new Error("no frontmatter");
  return match[1];
}

function hashOf(skill: string): string | undefined {
  return /content-hash: ([0-9a-f]+)/.exec(skill)?.[1];
}

describe("flow-markdown skill as a repository receives it", () => {
  const skill = renderRepoSkill("flow-markdown", "2026.10.14");

  it("writes frontmatter with name, description and metadata", () => {
    const fm = frontmatterOf(skill);
    expect(fm).toMatch(/^name: flow-markdown$/m);
    expect(fm).toMatch(/^description: .*Flow.*\.md files.*$/m);
    expect(fm).toMatch(/^always_on: true$/m);
    expect(fm).toMatch(/^metadata:$/m);
    expect(fm).toMatch(/^ {2}generated-by: flow-editor$/m);
    expect(fm).toMatch(/^ {2}content-hash: [0-9a-f]{12}$/m);
    expect(fm).toMatch(/^ {2}extension-version: "2026\.10\.14"$/m);
  });

  it("includes every hand-writable example, the Flow-only list and the lint pointer", () => {
    for (const feature of SYNTAX_FEATURES) {
      expect(skill).toContain(`### ${feature.name}\n`);
      expect(skill).toContain(feature.whenToUse);
      if (feature.handWritable) expect(skill).toContain(feature.example);
    }
    expect(skill).toContain("## Flow-only blocks");
    expect(skill).toContain("## After writing");
    expect(skill).toContain("`flow-markdown`");
    expect(skill).toContain("`flow_validate_markdown`");
    expect(skill).toContain(
      `${LINT_RULES[0].code} to ${LINT_RULES[LINT_RULES.length - 1].code}`,
    );
    expect(skill).toMatch(/GFM stays valid/);
  });

  it("lists the features that render only in Flow in one sentence", () => {
    const line = /^Renders only in Flow.*$/m.exec(skill)?.[0] ?? "";
    for (const feature of SYNTAX_FEATURES) {
      if (feature.handWritable && feature.githubFallback) {
        expect(line).toContain(feature.name);
      } else if (feature.handWritable) {
        expect(line).not.toContain(feature.name);
      }
    }
    expect(skill).not.toContain("On GitHub:");
  });

  it("gives syntax for every Flow-only block and forbids invented bodies", () => {
    const flowOnly = skill.slice(
      skill.indexOf("## Flow-only blocks"),
      skill.indexOf("## More supported syntax"),
    );
    for (const id of ["drawing", "bpmn", "dmn", "form", "spreadsheet"]) {
      const feature = SYNTAX_FEATURES.find((f) => f.id === id);
      expect(feature?.handWritable).toBe(false);
      expect(flowOnly).toContain(`### ${feature?.name}\n`);
      expect(flowOnly).toContain(feature?.sample);
    }
    expect(flowOnly).toContain("```drawing fence");
    expect(flowOnly).toContain("flow-preview");
    expect(flowOnly).toMatch(/path:.*name:/);
    expect(flowOnly).toMatch(
      /never invent Excalidraw JSON, BPMN XML, DMN XML or form JSON/,
    );
    expect(flowOnly).toMatch(/open the file in Flow/i);
  });

  it("teaches OFK blocks, .ofk links, views and the diagram tools (spec 168 FR-021)", () => {
    const ofk = skill.slice(
      skill.indexOf("### OFK diagrams"),
      skill.indexOf("## Flow-only blocks"),
    );
    expect(ofk).toContain("```ofk\n%% ofk 1\n");
    expect(ofk).toMatch(/\]\([^)]+\.ofk\)/);
    expect(ofk).toContain('view="Title"');
    for (const tool of [
      "flow_get_diagram_syntax",
      "flow_validate_diagram",
      "flow_get_diagram",
    ]) {
      expect(ofk).toContain(`\`${tool}\``);
    }
  });

  it("lists supported extras, unsupported syntax and save normalisations", () => {
    for (const n of [...SUPPORTED_NOTES, ...UNSUPPORTED_NOTES]) {
      expect(skill).toContain(`- ${n.name}:`);
      expect(skill).toContain(n.note);
    }
    expect(skill).toContain("## Not supported");
    expect(skill).toContain("## Normalised on save");
    for (const n of SAVE_NORMALISATIONS) {
      expect(skill).toContain(`${n.before} → ${n.after}`);
    }
    expect(skill).toMatch(/link chip/);
  });

  it("stays lightweight (loaded into agent context)", () => {
    // Includes the review-comments entry (spec 203).
    expect(skill.split(/\s+/).length).toBeLessThan(1500);
  });

  it("wraps examples containing ``` in a longer fence", () => {
    expect(skill).toContain("````markdown\n```toc\nlevel: 3\n```\n````");
    expect(skill).toContain(
      "```markdown\nThe release ships on <mark>March 3</mark>.\n```",
    );
  });

  it("lints clean itself (it is a .md file in the repo)", () => {
    expect(lintMarkdown(skill)).toEqual([]);
  });

  it("contains no em dashes", () => {
    expect(skill).not.toContain("—");
  });

  it("tells agents not to hard-wrap prose", () => {
    expect(skill).toContain("on one line");
  });

  it("has no generated-block markers or placeholders left", () => {
    expect(skill).not.toMatch(/GENERATED|\{\{/);
  });

  it("keeps the content hash independent of the extension version", () => {
    const other = renderRepoSkill("flow-markdown", "9.9.9");
    expect(hashOf(other)).toBe(hashOf(skill));
    expect(other).not.toBe(skill);
  });
});

describe("classifying an installed flow-markdown skill", () => {
  const bundled = loadRepoSkill("flow-markdown");
  const skill = renderRepoSkill("flow-markdown", "1.0.0");

  it("returns missing when there is no file", async () => {
    expect(await classifySkillText(bundled, undefined)).toBe("missing");
  });

  it("returns current for a freshly written skill from any version", async () => {
    expect(await classifySkillText(bundled, skill)).toBe("current");
    expect(
      await classifySkillText(
        bundled,
        renderRepoSkill("flow-markdown", "2.0.0"),
      ),
    ).toBe("current");
  });

  it("returns current with CRLF line endings", async () => {
    expect(await classifySkillText(bundled, skill.replace(/\n/g, "\r\n"))).toBe(
      "current",
    );
  });

  it("returns user-owned when the generated-by marker is removed", async () => {
    const edited = skill.replace("  generated-by: flow-editor\n", "");
    expect(await classifySkillText(bundled, edited)).toBe("user-owned");
    expect(await classifySkillText(bundled, "# My own skill\n")).toBe(
      "user-owned",
    );
  });

  it("returns outdated when the stored hash differs", async () => {
    const stale = skill.replace(
      /content-hash: [0-9a-f]+/,
      "content-hash: 000000000000",
    );
    expect(await classifySkillText(bundled, stale)).toBe("outdated");
  });

  it("returns outdated when the body was modified", async () => {
    const modified = skill.replace("# Flow Markdown", "# Flow Markdown (old)");
    expect(await classifySkillText(bundled, modified)).toBe("outdated");
  });

  it("the repo copy in .opencode/skills is current (run npm run generate:skills)", async () => {
    const repoCopy = fs.readFileSync(
      path.join(REPO_ROOT, ".opencode/skills/flow-markdown/SKILL.md"),
      "utf8",
    );
    expect(await classifySkillText(bundled, repoCopy)).toBe("current");
  });
});

describe("skill syntax claims hold in the production save pipeline", () => {
  // The real save path (spec 135), not the sanitizeSerializedMarkdown fallback.
  const save = (md: string, compressTables = false) =>
    getEditorMarkdownForSync(makeSyncEditor(md).editor as never, {
      compressTables,
    });

  it.each(
    [...SUPPORTED_NOTES, ...UNSUPPORTED_NOTES, ...SAVE_KEPT_NOTES].flatMap(
      (n) => n.examples.map((e) => [n.name, e] as const),
    ),
  )("%s: %s saves unchanged", (_name, example) => {
    expect(save(example)).toBe(example);
  });

  it.each(
    SYNTAX_FEATURES.filter((f) => !f.handWritable).map(
      (f) => [f.id, f.sample ?? ""] as const,
    ),
  )("Flow-only %s sample saves unchanged", (_id, sample) => {
    expect(sample).not.toBe("");
    expect(save(sample).trimEnd()).toBe(sample);
  });

  it.each(
    SAVE_NORMALISATIONS.map((n) => [n.before, n.input, n.output] as const),
  )("%s normalises on save", (_before, input, output) => {
    expect(save(input)).toBe(output);
  });

  it("keeps hard breaks and pipes outside tables as written", () => {
    for (const md of ["a\\\nb", "a  \nb", "a\nb"]) {
      expect(save(md)).toBe(md);
    }
    expect(save("a | b | c", true)).toBe("a | b | c");
  });

  it("keeps table alignment and nested tasks", () => {
    const table = "| L | C | R |\n| :--- | :---: | ---: |\n| a | b | c |";
    expect(save(table)).toMatch(/\|\s*:-+\s*\|\s*:-+:\s*\|\s*-+:\s*\|/);
    const tasks = "- [x] Parent\n  - [ ] Child";
    expect(save(tasks)).toBe(tasks);
  });
});
