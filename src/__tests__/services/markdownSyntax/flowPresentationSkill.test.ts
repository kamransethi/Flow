/**
 * Spec 158 / 159 / 164: the flow-presentation bundled skill — frontmatter,
 * ownership states, the repo copy staying current, the wizard's gates, the
 * pattern library (`assets/pattern-library.html`) meeting its own contract
 * and matching its index, and the deck tool (`scripts/deck.cjs`).
 */
import * as fs from "fs";
import { createRequire } from "module";
import * as path from "path";
import { parseHtmlOutline } from "../../../editor/htmlOutlineModel";
import {
  classifySkillText,
  loadRepoSkill,
  readTreeSync,
  REPO_ROOT as ROOT,
  REPO_SKILLS_DIR,
  renderRepoSkill,
} from "../../helpers/repoSkills";

const PRESENTATION_SKILL_NAME = "flow-presentation";
const LIBRARY = "assets/pattern-library.html";
const TOOL = "scripts/deck.cjs";
const INDEX = "references/patterns.md";

interface Pattern {
  id: string;
  family: string;
  use: string;
  html: string;
}
interface Library {
  head: string;
  tail: string;
  patterns: Pattern[];
}
interface DeckTool {
  parseLibrary(html: string): Library;
  assemble(library: Library, ids: string[], title?: string): string;
  append(library: Library, deck: string, ids: string[]): string;
  check(html: string, library: Library): string[];
}

// The tool is a plain Node script users run; load it with Node's own require.
const tool = createRequire(__filename)(
  path.join(REPO_SKILLS_DIR, PRESENTATION_SKILL_NAME, TOOL),
) as DeckTool;

function frontmatter(skill: string): string {
  return /^---\n([\s\S]*?)\n---\n/.exec(skill)?.[1] ?? "";
}

function slideTitles(html: string): string[] {
  return parseHtmlOutline(html)
    .outline.groups.filter((g) => g.kind === "slide")
    .map((g) => g.title);
}

describe("flow-presentation skill", () => {
  const bundled = loadRepoSkill(PRESENTATION_SKILL_NAME);
  const skill = renderRepoSkill(PRESENTATION_SKILL_NAME, "1.2.3");
  const file = (rel: string) =>
    bundled.files.find((f) => f.path === rel)?.content ?? "";
  const libraryHtml = file(LIBRARY);
  const library = tool.parseLibrary(libraryHtml);

  it("has YAML-safe frontmatter with the generated-by marker", () => {
    const fm = frontmatter(skill);
    expect(fm).toContain(`name: ${PRESENTATION_SKILL_NAME}`);
    expect(fm).toContain("the Flow Outline");
    expect(fm).toContain("generated-by: flow-editor");
    expect(fm).toMatch(/content-hash: [0-9a-f]{12}/);
    const description = /^description: (.*)$/m.exec(fm)?.[1] ?? "";
    expect(description.length).toBeGreaterThan(40);
    // A plain YAML scalar may not contain ": " or " #".
    expect(description).not.toMatch(/: | #/);
  });

  it("is recommended for HTML files", () => {
    expect(bundled.recommendFor).toEqual([".html", ".htm"]);
    expect(bundled.label).toBe("Presentation skill");
  });

  it("classifies missing, current, outdated and user-owned files", async () => {
    expect(await classifySkillText(bundled, undefined)).toBe("missing");
    expect(await classifySkillText(bundled, skill)).toBe("current");
    expect(
      await classifySkillText(
        bundled,
        renderRepoSkill(PRESENTATION_SKILL_NAME, "9.9.9"),
      ),
    ).toBe("current");
    expect(await classifySkillText(bundled, `${skill}\nExtra line.\n`)).toBe(
      "outdated",
    );
    expect(
      await classifySkillText(
        bundled,
        "---\nname: flow-presentation\n---\n\nOur own rules.\n",
      ),
    ).toBe("user-owned");
  });

  it("the repo copy in .opencode/skills is current (run npm run generate:skills)", async () => {
    const copy = readTreeSync(
      path.join(ROOT, ".opencode/skills/flow-presentation"),
    );
    expect(await classifySkillText(bundled, copy.get("SKILL.md"), copy)).toBe(
      "current",
    );

    expect(
      fs.existsSync(
        path.join(ROOT, ".opencode/skills/flow-presentation/SKILL.md"),
      ),
    ).toBe(true);
  });

  it("ships every file the skill points to", () => {
    const shipped = bundled.files.map((f) => f.path);
    for (const rel of [
      LIBRARY,
      TOOL,
      INDEX,
      "references/storylines.md",
      "references/design-system.md",
    ]) {
      expect(shipped).toContain(rel);
      expect(bundled.body).toContain(rel.split("/").pop());
    }
    expect(shipped).not.toContain("assets/deck-template.html");
  });

  it("asks, then gates the deck on the brief, the outline and the look", () => {
    const body = bundled.body;
    for (const step of [
      "### 2. Brief, round 1",
      "### 3. Brief, round 2",
      "### 4. Gate 1: confirm the brief",
      "### 5. Gate 2: agree the outline",
      "### 6. Gate 3: agree the look on two real slides",
      "### 7. Build the deck",
    ]) {
      expect(body).toContain(step);
    }
    // In this order, so nothing is built before the outline is approved.
    const at = (s: string) => body.indexOf(s);
    expect(at("Gate 1")).toBeLessThan(at("Gate 2"));
    expect(at("Gate 2")).toBeLessThan(at("Gate 3"));
    expect(at("### 6. Gate 3")).toBeLessThan(at("deck.cjs new"));
    expect(body).toContain("No deck file exists before gate 3");
    expect(body).toContain("The pattern library is a vocabulary, not a deck");
    // The old storyline that mapped slide N to pattern N is gone.
    expect(body).not.toMatch(/the template follows it|Ten to seventeen/i);
  });

  it("every library slide is a pattern with a unique id, and the index lists exactly those ids", () => {
    const ids = library.patterns.map((p) => p.id);
    expect(ids.length).toBeGreaterThanOrEqual(30);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of library.patterns) {
      expect(p.html).toContain(`data-pattern="${p.id}"`);
      expect(p.use.length).toBeGreaterThan(20);
    }
    // Every <section> in the library is one of the parsed patterns.
    expect(libraryHtml.match(/<section\b/g)).toHaveLength(ids.length);

    const index = file(INDEX);
    const catalogue = index.slice(index.indexOf("## Catalogue"));
    const listed = [...catalogue.matchAll(/^\| `([a-z0-9-]+)` \|/gm)].map(
      (m) => m[1],
    );
    expect([...listed].sort()).toEqual([...ids].sort());
    // Every pattern named in "Pick by claim" exists.
    const pick = index.slice(
      index.indexOf("## Pick by claim"),
      index.indexOf("## Catalogue"),
    );
    for (const m of pick.matchAll(/`([a-z0-9-]+)`/g)) {
      expect(ids).toContain(m[1]);
    }
  });

  it("its library gives one outline group per slide, titled by the h1", () => {
    expect(libraryHtml).toMatch(/^<!DOCTYPE html>/);
    const { outline } = parseHtmlOutline(libraryHtml);
    const titles = slideTitles(libraryHtml);
    expect(titles).toHaveLength(library.patterns.length);
    titles.forEach((t, i) => expect(t).toMatch(new RegExp(`^${i + 1} · \\S`)));
    expect(outline.groups[0]).toMatchObject({
      kind: "document",
      title: "Document",
    });
    expect(outline.groups.filter((g) => g.kind === "page")).toEqual([]);
  });

  it("deck.cjs check finds only example text and placeholders in the library", () => {
    const problems = tool.check(libraryHtml, library);
    expect(
      problems.filter(
        (p) => !/library text left|more library text|placeholder/.test(p),
      ),
    ).toEqual([]);
    expect(problems.some((p) => p.includes("library text left"))).toBe(true);
  });

  it("deck.cjs new and add build a numbered deck in the order given", () => {
    let deck = tool.assemble(
      library,
      ["title-plain", "exec-summary"],
      "Q4 & beyond",
    );
    deck = tool.append(library, deck, ["big-number", "the-ask"]);
    expect(deck).toContain("<title>Q4 &amp; beyond</title>");
    expect(deck).not.toContain("Pattern library for the flow-presentation");
    expect(deck.match(/<!-- \d+ [a-z0-9-]+ -->/g)).toEqual([
      "<!-- 1 title-plain -->",
      "<!-- 2 exec-summary -->",
      "<!-- 3 big-number -->",
      "<!-- 4 the-ask -->",
    ]);
    expect(
      [...deck.matchAll(/<span class="pg">(\d+)<\/span>/g)].map((m) => m[1]),
    ).toEqual(["2", "3", "4"]);
    expect(slideTitles(deck)).toHaveLength(4);
    expect(() => tool.assemble(library, ["no-such-pattern"])).toThrow(
      /Unknown pattern no-such-pattern/,
    );
  });

  describe("deck.cjs check", () => {
    const slide = (n: number, title: string, extra = "") =>
      `<!-- ${n} statement -->\n<section class="slide s-stmt" data-pattern="${
        n % 2 ? "statement" : "agenda"
      }">\n  <div class="in"><div class="kicker">Topic ${n}</div><h1>${title}</h1>${extra}</div>\n  <footer><span class="src">Source: the owner's notes</span><span class="pg">${n}</span></footer>\n</section>\n`;
    const deck = (...slides: string[]) =>
      `${library.head.replace(/<title>[\s\S]*?<\/title>/, "<title>Real deck</title>")}${slides.join("\n")}${library.tail}`;
    const clean = deck(
      slide(1, "Quarterly costs fell by a tenth."),
      slide(2, "Hiring stays flat until March."),
    );

    it("passes a finished deck", () => {
      expect(tool.check(clean, library)).toEqual([]);
    });

    it("reports each contract break", () => {
      const problems = (html: string) => tool.check(html, library).join("\n");
      expect(
        problems(deck(slide(1, "One.", "<h1>Two.</h1>"), slide(2, "Fine."))),
      ).toMatch(/Slide 1: has 2 <h1>/);
      expect(
        problems(
          deck(
            slide(1, "One."),
            slide(2, "Two.", '<img src="https://cdn.example/x.png" alt="">'),
          ),
        ),
      ).toMatch(/Remote URL/);
      expect(
        problems(deck(slide(1, "One.", '<p onclick="go()">x</p>'))),
      ).toMatch(/Inline event handler/);
      expect(
        problems(deck(slide(1, "Beacon is the record for every incident."))),
      ).toMatch(/library text left/);
      expect(
        problems(
          deck(slide(1, "One."), slide(2, "Two.", '<div class="ph">x</div>')),
        ),
      ).toMatch(/Slide 2: \.ph placeholder/);
      expect(
        problems(
          clean.replace('<div id="bar">', '<p>Press F</p><div id="bar">'),
        ),
      ).toMatch(/Text outside the slides: "Press F"/);
      expect(
        problems(
          clean.replace(
            '<span class="pg">2</span>',
            '<span class="pg">5</span>',
          ),
        ),
      ).toMatch(/Slide 2: footer page number is "5"/);
      expect(
        problems(
          clean.replace('data-pattern="agenda"', 'data-pattern="statement"'),
        ),
      ).toMatch(/Slide 2: same pattern as slide 1/);
    });
  });
});
