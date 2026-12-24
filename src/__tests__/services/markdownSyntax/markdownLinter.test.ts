/** @jest-environment node */

import {
  lintMarkdown,
  type MarkdownFinding,
} from "../../../services/markdownSyntax/markdownLinter";
import {
  LINT_RULES,
  SYNTAX_FEATURES,
} from "../../../services/markdownSyntax/syntaxRegistry";
import { fixtureIconCatalog } from "../../fixtures/iconIndex";

function lint(lines: string[]): MarkdownFinding[] {
  return lintMarkdown(lines.join("\n"));
}

function codes(findings: MarkdownFinding[]): string[] {
  return findings.map((f) => f.code);
}

describe("lintMarkdown", () => {
  describe("FM001 ==highlight==", () => {
    it("flags ==text== with its exact range", () => {
      const findings = lintMarkdown("The ==Q3 deadline== is fixed.");
      expect(findings).toHaveLength(1);
      expect(findings[0]).toMatchObject({
        code: "FM001",
        line: 0,
        startColumn: 4,
        endColumn: 19,
      });
      expect(findings[0].message).toContain("renders literally");
      expect(findings[0].fix).toBe(
        LINT_RULES.find((r) => r.code === "FM001")?.fix,
      );
    });

    it("does not flag comparisons with spaces or runs of equals signs", () => {
      expect(
        lint(["if a == b == c", "Title", "=====", "x === y === z"]),
      ).toEqual([]);
    });
  });

  describe("FM002 unclosed <mark> / color <span>", () => {
    it("flags an unclosed <mark> at the opening tag", () => {
      const findings = lintMarkdown("Ship <mark>Friday and more");
      expect(findings).toEqual([
        expect.objectContaining({
          code: "FM002",
          line: 0,
          startColumn: 5,
          endColumn: 11,
        }),
      ]);
    });

    it("flags an unclosed color span", () => {
      const findings = lintMarkdown(
        'Status: <span style="color: #E53935">blocked',
      );
      expect(findings).toEqual([
        expect.objectContaining({ code: "FM002", line: 0, startColumn: 8 }),
      ]);
    });

    it("accepts a tag closed later in the same paragraph", () => {
      expect(lint(["Ship <mark>Friday", "and more</mark>."])).toEqual([]);
    });

    it("flags a tag whose close is in the next paragraph", () => {
      const findings = lint(["Ship <mark>Friday", "", "more</mark>."]);
      expect(findings).toEqual([
        expect.objectContaining({ code: "FM002", line: 0, startColumn: 5 }),
      ]);
    });

    it("treats each table row as its own unit", () => {
      const findings = lint([
        "| A | B |",
        "| --- | --- |",
        "| <mark>x | y |",
        "| z</mark> | w |",
      ]);
      expect(findings).toEqual([
        expect.objectContaining({ code: "FM002", line: 2, startColumn: 2 }),
      ]);
    });

    it("ignores non-color spans", () => {
      expect(lintMarkdown('<span class="x">open')).toEqual([]);
    });
  });

  describe("FM003 ::: panels", () => {
    it("flags a panels fence with no closing :::", () => {
      const findings = lint([
        "::: panels",
        "| A | B |",
        "| --- | --- |",
        "",
        "More text.",
      ]);
      expect(findings).toEqual([
        expect.objectContaining({
          code: "FM003",
          line: 0,
          startColumn: 0,
          endColumn: 10,
        }),
      ]);
      expect(findings[0].message).toContain("no closing");
    });

    it("flags a panels fence with no table inside", () => {
      const findings = lint(["::: panels", "Just text.", ":::"]);
      expect(findings).toEqual([
        expect.objectContaining({ code: "FM003", line: 0 }),
      ]);
      expect(findings[0].message).toContain("no GFM table");
    });

    it("accepts a closed panels fence around a table", () => {
      expect(
        lint(["::: panels", "| A | B |", "| --- | --- |", "| 1 | 2 |", ":::"]),
      ).toEqual([]);
    });
  });

  describe("FM004 alert type", () => {
    it("flags an unknown alert type at the marker", () => {
      const findings = lint(["> [!INFO]", "> Body"]);
      expect(findings).toEqual([
        expect.objectContaining({
          code: "FM004",
          line: 0,
          startColumn: 2,
          endColumn: 9,
        }),
      ]);
    });

    it("accepts all five supported types in any case", () => {
      expect(
        lint([
          "> [!NOTE]",
          "",
          "> [!tip]",
          "",
          "> [!IMPORTANT]",
          "",
          "> [!Warning]",
          "",
          "> [!CAUTION]",
        ]),
      ).toEqual([]);
    });
  });

  describe("FM005 table cell count", () => {
    it("flags a body row with more cells than the header", () => {
      const findings = lint(["| A | B |", "| --- | --- |", "| 1 | 2 | 3 |"]);
      expect(findings).toEqual([
        expect.objectContaining({
          code: "FM005",
          line: 2,
          startColumn: 8,
          endColumn: 13,
        }),
      ]);
      expect(findings[0].message).toContain("3 cells");
    });

    it("accepts rows with fewer cells and escaped pipes", () => {
      expect(
        lint([
          "| A | B | C |",
          "| --- | :-: | ---: |",
          "| 1 |",
          "| a \\| b | c | d |",
          "",
          "| x | y | z | w |",
        ]),
      ).toEqual([]);
    });

    it("does not count a pipe inside inline code as a cell boundary", () => {
      expect(
        lint(["| A | B |", "| --- | --- |", "| `ok|error` | 2 |"]),
      ).toEqual([]);
    });

    it("explains an unescaped wikilink alias pipe inside a table", () => {
      const findings = lint([
        "| A | B |",
        "| --- | --- |",
        "| [[doc|Doc]] | 2 |",
      ]);
      expect(codes(findings)).toEqual(["FM005"]);
      expect(findings[0].message).toContain("wikilink alias");
      expect(
        lint(["| A | B |", "| --- | --- |", "| [[doc\\|Doc]] | 2 |"]),
      ).toEqual([]);
    });

    it("handles tables without leading and trailing pipes", () => {
      expect(codes(lint(["A | B", "--- | ---", "1 | 2 | 3"]))).toEqual([
        "FM005",
      ]);
      expect(lint(["A | B", "--- | ---", "1 | 2"])).toEqual([]);
    });
  });

  describe("FM006 image size syntax", () => {
    it("flags {width=...}", () => {
      const findings = lintMarkdown("![shot](a.png){width=300}");
      expect(findings).toEqual([
        expect.objectContaining({
          code: "FM006",
          line: 0,
          startColumn: 0,
          endColumn: 25,
        }),
      ]);
    });

    it("flags =WxH", () => {
      const findings = lintMarkdown("See ![shot](a.png =300x200) here");
      expect(findings).toEqual([
        expect.objectContaining({
          code: "FM006",
          line: 0,
          startColumn: 4,
          endColumn: 27,
        }),
      ]);
    });

    it("accepts plain images and <img width>", () => {
      expect(
        lint([
          "![shot](a.png)",
          '<img src="a.png" alt="shot" width="300" />',
          '![shot](a.png "title")',
        ]),
      ).toEqual([]);
    });
  });

  describe("FM007 HTML comments", () => {
    it("flags an unclosed comment at the opener", () => {
      const findings = lint(["Text", "x <!-- TODO", "more"]);
      expect(findings).toEqual([
        expect.objectContaining({
          code: "FM007",
          line: 1,
          startColumn: 2,
          endColumn: 6,
        }),
      ]);
    });

    it("accepts single- and multi-line comments", () => {
      expect(lint(["<!-- one -->", "<!--", "two", "-->", "after"])).toEqual([]);
    });

    it("skips other rules inside comments", () => {
      expect(lint(["<!--", "==draft== [[open", "> [!INFO]", "-->"])).toEqual(
        [],
      );
      expect(lintMarkdown("a <!-- ==x== --> b")).toEqual([]);
    });
  });

  describe("FM008 code fences", () => {
    it("flags a fence that is never closed", () => {
      const findings = lint(["Intro", "", "```js", "const a = 1;"]);
      expect(findings).toEqual([
        expect.objectContaining({
          code: "FM008",
          line: 2,
          startColumn: 0,
          endColumn: 5,
        }),
      ]);
    });

    it("requires the closing fence to use the same char and at least the same length", () => {
      expect(codes(lint(["````", "```", "~~~~"]))).toEqual(["FM008"]);
      expect(lint(["````", "```", "`````"])).toEqual([]);
      expect(lint(["~~~", "```", "~~~"])).toEqual([]);
    });

    it("skips rules inside fenced code, including fences in list items and quotes", () => {
      expect(
        lint([
          "```markdown",
          "==x== > [!INFO] [[open <mark>",
          "| A |",
          "| --- |",
          "| 1 | 2 |",
          "<!--",
          "```",
          "",
          "1. Step",
          "   ~~~",
          "   ==y==",
          "   ~~~",
          "",
          "> ```",
          "> ==z==",
          "> ```",
        ]),
      ).toEqual([]);
    });
  });

  describe("FM009 wikilinks", () => {
    it("flags [[ with no ]] on the same line", () => {
      const findings = lintMarkdown("See [[architecture and more");
      expect(findings).toEqual([
        expect.objectContaining({
          code: "FM009",
          line: 0,
          startColumn: 4,
          endColumn: 27,
        }),
      ]);
    });

    it("accepts closed wikilinks, aliases and embeds", () => {
      expect(
        lint(["See [[a]] and [[b|B]].", "![[glossary]]", "[[x]] [[y]]"]),
      ).toEqual([]);
    });

    it("does not flag prose that mentions the [[ trigger itself", () => {
      expect(
        lint(["Type [[ to open suggestions.", "char: '[[',", "typing [[."]),
      ).toEqual([]);
    });
  });

  describe("FM010 unknown panel icon", () => {
    const iconCatalog = fixtureIconCatalog();

    function lintIcons(lines: string[]): MarkdownFinding[] {
      return lintMarkdown(lines.join("\n"), { iconCatalog });
    }

    function panels(header: string, body = "| x | y |"): string[] {
      return ["::: panels", header, "| --- | --- |", body, ":::"];
    }

    it("flags an unknown bracket-form icon with its exact range", () => {
      const findings = lintIcons(
        panels("| :icon[ph:rockt]:<br>Launch | :check:<br>Done |"),
      );
      expect(findings).toEqual([
        expect.objectContaining({
          code: "FM010",
          line: 1,
          startColumn: 2,
          endColumn: 18,
        }),
      ]);
      expect(findings[0].message).toBe(
        "Unknown icon `ph:rockt`; it renders as a missing-icon glyph. Pick one in the editor's icon picker.",
      );
      expect(findings[0].fix).toBe(
        LINT_RULES.find((r) => r.code === "FM010")?.fix,
      );
    });

    it("flags an unknown codicon and reports the bare id", () => {
      const findings = lintIcons(panels("| :check:<br>A | :chek:<br>B |"));
      expect(findings).toEqual([
        expect.objectContaining({
          code: "FM010",
          line: 1,
          startColumn: 17,
          endColumn: 23,
        }),
      ]);
      expect(findings[0].message).toContain("`chek`");
    });

    it("flags unknown icons in body rows and in icon-only cells", () => {
      const findings = lintIcons(
        panels("| :check: | :warning: |", "| :icon[fa6-solid:hose]: | B |"),
      );
      expect(findings).toEqual([
        expect.objectContaining({ code: "FM010", line: 3, startColumn: 2 }),
      ]);
    });

    it("flags a Phosphor weight the index does not have", () => {
      expect(
        codes(lintIcons(panels("| :icon[ph:rocket-thin]:<br>A | B |"))),
      ).toEqual(["FM010"]);
    });

    it("flags an icon from a set the index does not contain", () => {
      expect(
        codes(lintIcons(panels("| :icon[fa6-brands:github]:<br>A | B |"))),
      ).toEqual(["FM010"]);
    });

    it("accepts known icons from every form", () => {
      expect(
        lintIcons(
          panels(
            "| :check:<br>A | :icon[ph:rocket-bold]:<br>B |",
            "| :icon[fa6-solid:house]:<br>C | :icon[ph:traffic-light]: |",
          ),
        ),
      ).toEqual([]);
    });

    it("ignores icon-like text outside a panels block", () => {
      expect(
        lintIcons([
          "| :chek:<br>A | :icon[ph:rockt]: |",
          "| --- | --- |",
          "| x | y |",
          "",
          ":icon[ph:rockt]: in prose",
        ]),
      ).toEqual([]);
    });

    it("ignores shortcodes that are not the whole first line of a cell", () => {
      expect(
        lintIcons(
          panels(
            "| Title :chek:<br>A | :check: and :chek: |",
            "| A<br>:chek: | :icon[ph:rockt]:x<br>B |",
          ),
        ),
      ).toEqual([]);
    });

    it("ignores malformed shortcodes and unsupported sets", () => {
      expect(
        lintIcons(
          panels(
            "| :icon[ph:Rocket]:<br>A | :icon[mdi:home]:<br>B |",
            "| :icon[ph rocket]:<br>C | :Check:<br>D |",
          ),
        ),
      ).toEqual([]);
    });

    it("ignores shortcodes inside code spans and fenced code", () => {
      expect(
        lintIcons([
          ...panels("| `:chek:`<br>A | `:icon[ph:rockt]:` |"),
          "",
          "```markdown",
          "::: panels",
          "| :chek: | B |",
          "| --- | --- |",
          ":::",
          "```",
        ]),
      ).toEqual([]);
    });

    it("reports nothing when no catalog is available", () => {
      expect(
        lintMarkdown(
          panels("| :icon[ph:rockt]:<br>A | :chek:<br>B |").join("\n"),
        ),
      ).toEqual([]);
      expect(
        lintMarkdown(
          panels("| :icon[ph:rockt]:<br>A | :chek:<br>B |").join("\n"),
          { iconCatalog: null },
        ),
      ).toEqual([]);
    });

    it("keeps the panels registry example clean against the catalog", () => {
      const example = SYNTAX_FEATURES.find((f) => f.id === "panels")?.example;
      expect(example).toBeDefined();
      expect(lintMarkdown(example ?? "", { iconCatalog })).toEqual([]);
    });
  });

  describe("FM010 unknown frontmatter icon", () => {
    const iconCatalog = fixtureIconCatalog();

    function lintFm(lines: string[]): MarkdownFinding[] {
      return lintMarkdown(lines.join("\n"), { iconCatalog });
    }

    it("flags an unknown set:name icon with the exact range of the value", () => {
      const findings = lintFm([
        "---",
        "title: Doc",
        "icon: ph:acorn",
        "---",
        "Body",
      ]);
      expect(findings).toEqual([
        expect.objectContaining({
          code: "FM010",
          line: 2,
          startColumn: 6,
          endColumn: 14,
        }),
      ]);
      expect(findings[0].message).toBe(
        "Unknown icon `ph:acorn` in the frontmatter `icon:` field; it renders as a missing-icon glyph. Pick one in the editor's icon picker.",
      );
      expect(findings[0].fix).toBe(
        LINT_RULES.find((r) => r.code === "FM010")?.fix,
      );
    });

    it("flags an unknown bare codicon name", () => {
      expect(lintFm(["---", "icon: rockt", "---"])).toEqual([
        expect.objectContaining({
          code: "FM010",
          line: 1,
          startColumn: 6,
          endColumn: 11,
        }),
      ]);
    });

    it("accepts known icons from every form", () => {
      for (const id of ["rocket", "ph:rocket-bold", "fa6-solid:house"]) {
        expect(lintFm(["---", `icon: ${id}`, "---", "Body"])).toEqual([]);
      }
    });

    it("reads single- and double-quoted values and reports the id inside the quotes", () => {
      expect(lintFm(["---", "icon: 'ph:acorn'", "---"])).toEqual([
        expect.objectContaining({ line: 1, startColumn: 7, endColumn: 15 }),
      ]);
      expect(lintFm(["---", 'icon: "ph:acorn"', "---"])).toEqual([
        expect.objectContaining({ line: 1, startColumn: 7, endColumn: 15 }),
      ]);
      expect(lintFm(["---", "icon: 'ph:rocket'", "---"])).toEqual([]);
    });

    it("ignores a trailing YAML comment and surrounding spaces", () => {
      expect(lintFm(["---", "icon:   ph:acorn   # note", "---"])).toEqual([
        expect.objectContaining({ line: 1, startColumn: 8, endColumn: 16 }),
      ]);
      expect(lintFm(["---", "icon: 'ph:acorn' # note", "---"])).toEqual([
        expect.objectContaining({ line: 1, startColumn: 7, endColumn: 15 }),
      ]);
    });

    it("matches the key case-insensitively, like the properties pane", () => {
      expect(codes(lintFm(["---", "Icon: ph:acorn", "---"]))).toEqual([
        "FM010",
      ]);
    });

    it("does not flag emoji or free text that is not an icon id", () => {
      expect(lintFm(["---", "icon: 🚀", "---"])).toEqual([]);
      expect(lintFm(["---", "icon: My Icon", "---"])).toEqual([]);
      expect(lintFm(["---", "icon: mdi:home", "---"])).toEqual([]);
      expect(lintFm(["---", "icon:", "---"])).toEqual([]);
    });

    it("ignores other keys and nested icon keys", () => {
      expect(
        lintFm(["---", "iconic: ph:acorn", "meta:", "  icon: ph:acorn", "---"]),
      ).toEqual([]);
    });

    it("ignores icon lines when there is no frontmatter", () => {
      expect(lintFm(["# Doc", "", "icon: ph:acorn"])).toEqual([]);
    });

    it("does not treat a later --- block as frontmatter", () => {
      expect(
        lintFm(["# Doc", "", "---", "icon: ph:acorn", "---", "Body"]),
      ).toEqual([]);
    });

    it("reports nothing when no catalog is available", () => {
      expect(lintMarkdown(["---", "icon: ph:acorn", "---"].join("\n"))).toEqual(
        [],
      );
    });

    it("keeps the frontmatter registry example clean against the catalog", () => {
      const example = SYNTAX_FEATURES.find(
        (f) => f.id === "frontmatter",
      )?.example;
      expect(example).toContain("icon:");
      expect(lintMarkdown(example ?? "", { iconCatalog })).toEqual([]);
    });
  });

  describe("exclusions", () => {
    it("skips inline code spans and keeps columns aligned", () => {
      expect(lintMarkdown("Use `==x==` or ``a `[[b` c``")).toEqual([]);
      const findings = lintMarkdown("`==a==` then ==b==");
      expect(findings).toEqual([
        expect.objectContaining({
          code: "FM001",
          startColumn: 13,
          endColumn: 18,
        }),
      ]);
    });

    it("skips leading YAML frontmatter", () => {
      expect(
        lint(["---", "title: ==x==", "tags: [[a", "---", "", "Body"]),
      ).toEqual([]);
    });

    it("does not treat a later --- block as frontmatter", () => {
      expect(codes(lint(["Body", "", "---", "==x==", "---"]))).toEqual([
        "FM001",
      ]);
    });

    it("handles CRLF line endings", () => {
      expect(lintMarkdown("```\r\n==x==\r\n```\r\n")).toEqual([]);
      expect(lintMarkdown("a\r\n==x==\r\n")).toEqual([
        expect.objectContaining({ code: "FM001", line: 1, endColumn: 5 }),
      ]);
    });
  });

  it("returns findings sorted by line then column", () => {
    const findings = lint(["==b== ==a==", "", "> [!INFO]", "[[x"]);
    expect(findings.map((f) => [f.line, f.startColumn])).toEqual([
      [0, 0],
      [0, 6],
      [2, 2],
      [3, 0],
    ]);
  });

  it("returns no findings for a plain GFM document", () => {
    const doc = [
      "# Title",
      "",
      "Some **bold**, _italic_, ~~strike~~ and `code` text with a [link](https://example.com).",
      "",
      "- item one",
      "- item two",
      "  - nested",
      "",
      "1. first",
      "2. second",
      "",
      "> A quote.",
      "",
      "| Name | Value |",
      "| :--- | ----: |",
      "| a    | 1     |",
      "",
      "```ts",
      "const x = a == b;",
      "```",
      "",
      "![diagram](images/diagram.png)",
      "",
      "---",
      "",
      "Footer.",
    ];
    expect(lint(doc)).toEqual([]);
  });

  it.each(
    SYNTAX_FEATURES.filter((f) => f.handWritable).map((f) => [f.id, f.example]),
  )("registry example %s lints clean", (_id, example) => {
    expect(lintMarkdown(example)).toEqual([]);
  });

  it("lints a 1 MB document quickly", () => {
    const block = [
      "# Heading",
      "",
      "Text with <mark>highlight</mark> and [[link]] and `code`.",
      "",
      "| A | B |",
      "| --- | --- |",
      "| 1 | 2 |",
      "",
      "```js",
      "x == y",
      "```",
      "",
    ].join("\n");
    const text = block.repeat(Math.ceil(1_000_000 / block.length));
    // Best of three: one slow run under a loaded gate must not fail a linear-time check.
    let best = Infinity;
    for (let i = 0; i < 3 && best >= 500; i++) {
      const start = Date.now();
      expect(lintMarkdown(text)).toEqual([]);
      best = Math.min(best, Date.now() - start);
    }
    expect(best).toBeLessThan(500);
  });
});
