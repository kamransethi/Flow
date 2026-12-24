/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * Single source of truth for the editor's author-facing Markdown syntax
 * extensions (spec 120, FR-001/FR-002). The repo skill (`skillGenerator.ts`)
 * and the lint engine (`markdownLinter.ts`) both derive from these tables.
 *
 * Pure data: no `vscode`, no webview imports. Bundled into both the extension
 * host and the standalone MCP stdio server.
 *
 * Every hand-writable `example` must be the exact Markdown the editor
 * serializes back unchanged (verified by the `@roundtrip` Playwright suite),
 * and must lint clean.
 */

export type LintRuleCode =
  | "FM001"
  | "FM002"
  | "FM003"
  | "FM004"
  | "FM005"
  | "FM006"
  | "FM007"
  | "FM008"
  | "FM009"
  | "FM010";

export interface LintRule {
  code: LintRuleCode;
  title: string;
  fix: string;
}

export interface SyntaxFeature {
  /** Stable id, e.g. "highlight". */
  id: string;
  /** Display name, e.g. "Highlight". */
  name: string;
  /** One-line syntax summary. */
  syntax: string;
  /** Guidance for agents on when to use the feature. */
  whenToUse: string;
  /** Canonical Markdown; must round-trip unchanged. Empty when not hand-writable. */
  example: string;
  /** Flow-only blocks only: a sample shown in the skill. Must save unchanged. */
  sample?: string;
  ruleCodes: LintRuleCode[];
  /** false => a Flow-only block: listed with its syntax and guidance, not in the round-trip suite. */
  handWritable: boolean;
  /**
   * What GitHub's Markdown view shows instead, for features that render only
   * in Flow. null when GitHub renders the feature as intended.
   */
  githubFallback: string | null;
}

export const LINT_RULES: readonly LintRule[] = [
  {
    code: "FM001",
    title: "Unsupported `==highlight==` syntax",
    fix: "Use `<mark>text</mark>` instead of `==text==`.",
  },
  {
    code: "FM002",
    title: "Unclosed `<mark>` or color `<span>`",
    fix: "Close the tag with `</mark>` or `</span>` in the same paragraph or table cell.",
  },
  {
    code: "FM003",
    title: "Malformed `::: panels` block",
    fix: "Put a GFM table (header row and separator row) between `::: panels` and a closing `:::` line.",
  },
  {
    code: "FM004",
    title: "Unknown alert type",
    fix: "Use one of `[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]` or `[!CAUTION]`.",
  },
  {
    code: "FM005",
    title: "Table row has more cells than the header",
    fix: "Remove the extra cells or escape a literal pipe as `\\|`; use `<br>` for line breaks inside a cell.",
  },
  {
    code: "FM006",
    title: "Unsupported image size syntax",
    fix: 'Use `<img src="..." alt="..." width="..." />` to size an image.',
  },
  {
    code: "FM007",
    title: "Unclosed HTML comment",
    fix: "Close the comment with `-->`.",
  },
  {
    code: "FM008",
    title: "Unclosed code fence",
    fix: "Close the fence with a line of the same fence characters, at least as many as the opening.",
  },
  {
    code: "FM009",
    title: "Unclosed wikilink",
    fix: "Close the wikilink with `]]` on the same line, e.g. `[[doc-name]]`.",
  },
  {
    code: "FM010",
    title: "Unknown icon",
    fix: "Pick an icon in the editor's icon picker, or use a known one: `:check:` or `:icon[ph:rocket]:` in a panel, `icon: check` or `icon: ph:rocket` in frontmatter.",
  },
];

export const SYNTAX_FEATURES: readonly SyntaxFeature[] = [
  {
    id: "highlight",
    name: "Highlight",
    syntax: "<mark>text</mark>",
    whenToUse:
      "Mark the one or two key facts per section, such as a deadline or a number. Not for decoration or whole sentences.",
    example: "The release ships on <mark>March 3</mark>.",
    ruleCodes: ["FM001", "FM002"],
    handWritable: true,
    githubFallback: null,
  },
  {
    id: "text-color",
    name: "Text color",
    syntax: '<span style="color: #RRGGBB">text</span>',
    whenToUse:
      "Color a short status word, such as red for blocked. Use sparingly and pair it with the word itself.",
    example: 'Status: <span style="color: #E53935">blocked</span>',
    ruleCodes: ["FM002"],
    handWritable: true,
    githubFallback: "plain text, without the color",
  },
  {
    id: "table-line-breaks",
    name: "Line breaks in table cells",
    syntax: "<br> inside a table cell",
    whenToUse:
      "A table cell with several lines or a short list. A raw newline or an unescaped | breaks the table.",
    example: [
      "| Step  | Details      |",
      "| ----- | ------------ |",
      "| Build | Run tests<br>Package VSIX |",
    ].join("\n"),
    ruleCodes: ["FM005"],
    handWritable: true,
    githubFallback: null,
  },
  {
    id: "panels",
    name: "Panels",
    syntax:
      "::: panels, then a GFM table, then :::. Each cell is a card: :icon-name:<br>Title<br>Body. The icon is a codicon (:check:) or :icon[set:name]: for Phosphor (:icon[ph:rocket]:) and Font Awesome (:icon[fa6-solid:house]:, fa6-regular, fa6-brands)",
    whenToUse:
      "Side-by-side comparisons or status cards, 2 to 4 columns. Each cell is `:icon:<br>Title<br>Body`. Icons: a codicon (`:check:`, `:warning:`), `:icon[ph:rocket]:` for Phosphor (suffixes -thin, -light, -bold, -fill, -duotone) or `:icon[fa6-solid:house]:` for Font Awesome. Names: `flow_search_icons`.",
    example: [
      "::: panels",
      "| :check:<br>Option A<br>Ships this sprint | :warning:<br>Option B<br>Needs a security review | :icon[ph:rocket-bold]:<br>Option C<br>Launches behind a feature flag |",
      "| ----------------- | ----------------------- | ------------------------------ |",
      ":::",
    ].join("\n"),
    ruleCodes: ["FM003", "FM005", "FM010"],
    handWritable: true,
    githubFallback:
      "a plain table, with the `::: panels` lines and icon shortcodes as literal text",
  },
  {
    id: "image-size",
    name: "Image sizing",
    syntax: '<img src="path" alt="description" width="pixels" />',
    whenToUse:
      "When a screenshot or diagram is too large at its natural size. Otherwise use a plain ![alt](path) image.",
    example:
      '<img src="images/settings.png" alt="Settings panel" width="400" />',
    ruleCodes: ["FM006"],
    handWritable: true,
    githubFallback: null,
  },
  {
    id: "alerts",
    name: "Alerts",
    syntax: "> [!NOTE], > [!TIP], > [!IMPORTANT], > [!WARNING] or > [!CAUTION]",
    whenToUse:
      "Risks, caveats, prerequisites and breaking changes. WARNING or CAUTION for anything that can lose data or break a build, NOTE or TIP for helpful asides, IMPORTANT for prerequisites.",
    example: [
      "> [!WARNING]",
      "> Back up the database before running the migration.",
    ].join("\n"),
    ruleCodes: ["FM004"],
    handWritable: true,
    githubFallback: null,
  },
  {
    id: "wikilinks",
    name: "Wikilinks",
    syntax: "[[doc-name]] or [[doc-name|label]]",
    whenToUse:
      "Links to other Markdown documents in this workspace. Use regular [text](url) links for external URLs.",
    example: "See [[architecture]] and [[release-process|the release guide]].",
    ruleCodes: ["FM009"],
    handWritable: true,
    githubFallback: "literal `[[doc-name]]` text, not a link",
  },
  {
    id: "embeds",
    name: "Embeds",
    syntax: "![[doc-name]] or ![[doc-name|label]]",
    whenToUse:
      "Point to a shared document, such as a glossary, instead of copying it; `![[doc-name|label]]` adds a label. On its own line it renders as a card with an Open action; inside a sentence it is a link chip.",
    example: "![[glossary]]",
    ruleCodes: ["FM009"],
    handWritable: true,
    githubFallback:
      "literal `![[doc-name]]` text; the embedded document is not shown",
  },
  {
    id: "html-comments",
    name: "HTML comments",
    syntax: "<!-- comment -->",
    whenToUse:
      "Notes for authors and reviewers that should not render, such as TODOs or the source of a number.",
    example: "<!-- TODO: confirm the rollout date with the platform team -->",
    ruleCodes: ["FM007"],
    handWritable: true,
    githubFallback: null,
  },
  {
    id: "review-comments",
    name: "Review comments",
    syntax:
      "%% Author: comment %% inline, or %% on its own line above a comment block closed by another %%-only line",
    whenToUse:
      "Feedback stored in the file for a reviewer or an AI agent. Resolve deletes it. Never put one in code.",
    example: "The release ships March 3. %% Dana: Confirm the date. %%",
    ruleCodes: [],
    handWritable: true,
    githubFallback: "literal `%% Author: comment %%` text",
  },
  {
    id: "toc",
    name: "Table of contents",
    syntax: "```toc fence containing level: N (deepest heading level to list)",
    whenToUse:
      "Long documents, placed near the top. `level: N` is the deepest heading to list; the list is computed, so don't write it by hand.",
    example: ["```toc", "level: 3", "```"].join("\n"),
    ruleCodes: ["FM008"],
    handWritable: true,
    githubFallback:
      "a code block containing `level: N`, not a list of headings",
  },
  {
    id: "task-lists",
    name: "Task lists",
    syntax: "- [ ] open item, - [x] done item",
    whenToUse:
      "Checklists, action items and acceptance criteria a reader will tick off in the editor.",
    example: ["- [x] Write the migration", "- [ ] Run it in staging"].join(
      "\n",
    ),
    ruleCodes: [],
    handWritable: true,
    githubFallback: null,
  },
  {
    id: "frontmatter",
    name: "Frontmatter",
    syntax:
      "YAML between --- lines at the very top of the file. icon: takes an icon id: a codicon name (icon: rocket) or set:name for Phosphor (icon: ph:rocket) and Font Awesome (icon: fa6-solid:house, fa6-regular, fa6-brands)",
    whenToUse:
      "Document metadata (title, owner, status, tags, icon) at the very top of the file. `icon:` takes a codicon (`rocket`), `ph:rocket` or `fa6-solid:house`, unquoted. Names: `flow_search_icons`.",
    example: [
      "---",
      "title: Release plan",
      "status: draft",
      "icon: ph:rocket",
      "---",
    ].join("\n"),
    ruleCodes: ["FM010"],
    handWritable: true,
    githubFallback: null,
  },
  {
    id: "mermaid",
    name: "Mermaid diagrams",
    syntax: "```mermaid fenced block",
    whenToUse:
      "Small flowcharts, sequence and state diagrams, and any diagram read on GitHub (GitHub renders Mermaid, not OFK). Check the chart with `flow_validate_diagram` (kind `mermaid`).",
    example: [
      "```mermaid",
      "graph TD",
      "  A[Request] --> B[Review]",
      "```",
    ].join("\n"),
    ruleCodes: ["FM008"],
    handWritable: true,
    githubFallback: null,
  },
  {
    id: "ofk",
    name: "OFK diagrams (OpenFlowKit)",
    syntax:
      '```ofk fenced block (optional view="Title" after ofk), or a link to a .ofk file; read flow_get_diagram_syntax before writing',
    whenToUse:
      'Architecture, C4 and cloud diagrams with icons (`aws/lambda`, `gcp/pubsub`, `tech/react`), groups or several views of one model; also flowchart, sequence, state, ERD, class, mindmap, gitgraph, chart and wireframe. Read the grammar with `flow_get_diagram_syntax` (kind `ofk`, optional `family`) before writing, and check the text with `flow_validate_diagram` (kind `ofk`) after. `ofk view="Title"` on the fence picks one view of a multi-view model. Keep a large or shared model in a `.ofk` file and link it alone on its line: `[Platform](arch/platform.ofk)`. Read an existing diagram with `flow_get_diagram`. Icon names: `flow_search_icons` (target `ofk`).',
    example: [
      "```ofk",
      "%% ofk 1",
      "architecture right",
      "User [person]",
      "group AWS [aws/cloud] {",
      "  API [aws/lambda]",
      "  DB [aws/dynamodb]",
      "}",
      "User -> API : HTTPS",
      "API -> DB : reads",
      "```",
    ].join("\n"),
    ruleCodes: [],
    handWritable: true,
    githubFallback: "a code block of OFK text",
  },
  {
    id: "spreadsheet",
    name: "Linked spreadsheet",
    syntax:
      "```spreadsheet fence with YAML path: (an .xlsx or .csv file) and name:",
    whenToUse:
      "Shows a workbook or CSV as a grid. Point to an existing file; don't paste data into the fence.",
    example: "",
    sample: [
      "```spreadsheet",
      "path: ./data/budget.xlsx",
      "name: Budget",
      "```",
    ].join("\n"),
    ruleCodes: ["FM008"],
    handWritable: false,
    githubFallback: "a code block containing the file path, not the grid",
  },
  {
    id: "drawing",
    name: "Drawing (Excalidraw)",
    syntax:
      "```drawing fence containing Excalidraw JSON, or a link alone on its line to an .excalidraw file",
    whenToUse:
      "The user draws it from the slash menu; prefer the file link for anything beyond a small sketch. If the user asks you to add elements, give them `fontFamily: 6` (Nunito) and `roughness: 0`. For a diagram you write yourself, use OFK.",
    example: "",
    sample: "[Login flow](diagrams/login.excalidraw)",
    ruleCodes: [],
    handWritable: false,
    githubFallback:
      "a code block of Excalidraw JSON, or a plain link to the `.excalidraw` file, not the drawing",
  },
  {
    id: "bpmn",
    name: "BPMN diagram",
    syntax:
      "```bpmn fence containing BPMN XML, or a link alone on its line to a .bpmn file",
    whenToUse:
      "Model it from the slash menu. A fenced body ends with a cached `<!-- flow-preview: ... -->` comment; leave it unchanged.",
    example: "",
    sample: "[Order process](diagrams/order.bpmn)",
    ruleCodes: [],
    handWritable: false,
    githubFallback:
      "a code block of BPMN XML, or a plain link to the `.bpmn` file, not the diagram",
  },
  {
    id: "dmn",
    name: "DMN decision",
    syntax:
      "```dmn fence containing DMN 1.3 XML, or a link alone on its line to a .dmn file",
    whenToUse:
      "Model it from the slash menu. A fenced body ends with a cached DRD `<!-- flow-preview: ... -->` comment; leave it as is.",
    example: "",
    sample: "[Discount decision](diagrams/discount.dmn)",
    ruleCodes: ["FM008"],
    handWritable: false,
    githubFallback:
      "a code block of DMN XML, or a plain link to the `.dmn` file, not the diagram",
  },
  {
    id: "form",
    name: "Form",
    syntax:
      "```form fence containing a form-js JSON schema, or a link to a .form file",
    whenToUse: "Designed from the slash menu; the block renders live in Flow.",
    example: "",
    sample: "[Intake](intake.form)",
    ruleCodes: ["FM008"],
    handWritable: false,
    githubFallback: "a code block of form JSON, or a link to the `.form` file",
  },
];

/** A supported or unsupported construct, listed in the skill without its own section. */
export interface SyntaxNote {
  name: string;
  /** Inline Markdown samples; each must save unchanged. */
  examples: string[];
  note: string;
}

/** Supported syntax beyond `SYNTAX_FEATURES`, verified against the save pipeline. */
export const SUPPORTED_NOTES: readonly SyntaxNote[] = [
  {
    name: "Hashtags",
    examples: ["#release", "#team/platform"],
    note: "The first character after `#` must be a letter, so `#123` and hex colors are not tags.",
  },
  {
    name: "File links",
    examples: ["[Setup](./setup.md)", "[Setup](<./docs/my setup.md>)"],
    note: "Wrap a path that contains spaces in `<>`.",
  },
  {
    name: "Images",
    examples: [
      '![Settings](images/settings.png "Settings panel")',
      "![Settings](<images/my settings.png>)",
      '<img src="images/settings.png" alt="Settings" width="400" height="300" />',
    ],
    note: "A title and `<>` paths are kept. `<img>` takes `width` and `height`.",
  },
  {
    name: "Table alignment",
    examples: [],
    note: "`:---`, `:---:` and `---:` in the separator row are kept on save.",
  },
  {
    name: "Nested tasks",
    examples: [],
    note: "A task list indented 2 spaces under a task item is kept on save.",
  },
  {
    name: "Inline and block HTML",
    examples: ["<kbd>Ctrl</kbd>", "x<sup>2</sup>", "<u>underlined</u>"],
    note: "`<details>` with `<summary>` is kept too. Underline is always saved as `<u>`.",
  },
];

/** Constructs Flow keeps as written but does not render. */
export const UNSUPPORTED_NOTES: readonly SyntaxNote[] = [
  {
    name: "Footnotes",
    examples: ["Text[^1]", "[^1]: The note"],
    note: "Kept verbatim on save, but not rendered as footnotes.",
  },
  {
    name: "Math",
    examples: ["$x^2$", "$$y$$"],
    note: "Kept as plain text; no math rendering.",
  },
  {
    name: "Highlight with `==`",
    examples: ["==text=="],
    note: "Typing `==text==` in the editor converts it to `<mark>`, but in a file it stays literal text. Write `<mark>text</mark>`.",
  },
];

/** A valid Markdown form the editor rewrites to its canonical form on save. */
export interface SaveNormalisation {
  /** Markdown shown in the skill, e.g. "`*` or `+` bullets". */
  before: string;
  after: string;
  /** Sample input and the exact Markdown the editor saves for it. */
  input: string;
  output: string;
}

export const SAVE_NORMALISATIONS: readonly SaveNormalisation[] = [
  {
    before: "`*` or `+` bullets",
    after: "`-`",
    input: "* a\n* b",
    output: "- a\n- b",
  },
  {
    before: "Setext headings (underlined with `===` or `---`)",
    after: "ATX `#` headings",
    input: "Title\n=====",
    output: "# Title",
  },
  {
    before: "`1)` ordered lists",
    after: "`1.`",
    input: "1) one\n2) two",
    output: "1. one\n2. two",
  },
  {
    before: "Reference links",
    after: "inline `[text](url)`",
    input: "[docs][d]\n\n[d]: https://example.com",
    output: "[docs](https://example.com)",
  },
  {
    before: "Autolinks `<url>`",
    after: "`[url](url)`",
    input: "<https://example.com>",
    output: "[https://example.com](https://example.com)",
  },
  {
    before: "`~~~` and indented code blocks",
    after: "backtick fences",
    input: "~~~\ncode\n~~~",
    output: "```\ncode\n```",
  },
  {
    before: "`[X]`",
    after: "`[x]`",
    input: "- [X] done",
    output: "- [x] done",
  },
  {
    before: "4-space list nesting",
    after: "2 spaces",
    input: "- a\n    - b",
    output: "- a\n  - b",
  },
  { before: "`~x~`", after: "`~~x~~`", input: "~x~", output: "~~x~~" },
  {
    before: "Bare URLs",
    after: "`[url](url)`",
    input: "see https://example.com",
    output: "see [https://example.com](https://example.com)",
  },
  {
    before: "Closing `#`s on a heading (`# Title #`)",
    after: "`# Title`",
    input: "# Title #",
    output: "# Title",
  },
  {
    before: "Unpadded table cells",
    after: "cells and separator dashes padded to the column width",
    input: "| a | bb |\n| --- | --- |\n| 1 | 2 |",
    output: "| a   | bb  |\n| --- | --- |\n| 1   | 2   |",
  },
  {
    before: "`<br>` outside a table",
    after: "`\\` + newline",
    input: "a<br>b",
    output: "a\\\nb",
  },
  {
    before:
      "Backslash escapes that change nothing (`snake\\_case`, `\\[x\\] text`, `2 \\* 3`, as older versions wrote them)",
    after: "the bare character",
    input: "snake\\_case \\[x\\] text 2 \\* 3",
    output: "snake_case [x] text 2 * 3",
  },
  {
    before: "An even number of blank lines between blocks",
    after: "one fewer (an odd number is kept)",
    input: "A\n\n\nB",
    output: "A\n\nB",
  },
];

/**
 * Text the save writes back exactly as it was read (spec 135). Every example
 * must save unchanged through `getEditorMarkdownForSync`.
 */
export const SAVE_KEPT_NOTES: readonly SyntaxNote[] = [
  {
    name: "Prose characters",
    examples: [
      "snake_case",
      "a < b",
      "2 * 3 * 4",
      "path\\to\\file",
      "[x] not a link",
      "price is $5",
    ],
    note: "The editor adds a backslash only where a character would otherwise become syntax.",
  },
  {
    name: "Character references",
    examples: ["AT&T", "&amp;", "&lt;", "&copy;", "&#169;"],
    note: "Shown in the editor as the character (`&lt;` as `<`) and saved exactly as written. Text you type that reads as a reference (`&copy;`) is saved with a backslash (`\\&copy;`) so it stays literal.",
  },
  {
    name: "Needed escapes",
    examples: [
      "\\*not emphasis\\*",
      "\\[a\\](b)",
      "\\# not a heading",
      "1\\. not a list",
    ],
    note: "Kept, so the text stays literal.",
  },
  {
    name: "Hard breaks",
    examples: [],
    note: "A `\\` + newline, two trailing spaces + newline and a plain newline are each saved the way they were written. A break typed with Shift+Enter is saved as `\\` + newline.",
  },
  {
    name: "Pipes outside tables",
    examples: ["a | b | c"],
    note: "With table compression on, only table lines are compressed.",
  },
];

/** Looks up a rule by code. Every code in `LintRuleCode` has an entry. */
export function getLintRule(code: LintRuleCode): LintRule {
  const rule = LINT_RULES.find((r) => r.code === code);
  if (!rule) {
    throw new Error(`Unknown lint rule ${code}`);
  }
  return rule;
}
