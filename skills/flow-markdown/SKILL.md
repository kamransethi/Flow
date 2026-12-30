---
name: flow-markdown
description: Write Markdown for {{product.name}} with its extended syntax (page breaks, highlights, alerts, panels, sized images, wikilinks, Mermaid and OFK diagrams). Use for every task that creates, edits or reviews .md files.
always_on: true
---

# Flow Markdown

{{product.name}} renders these extensions on top of GitHub Flavored Markdown (GFM). GFM stays valid: use the extensions in new content, and convert existing documents only when asked. Copy each form exactly; a near miss such as `{width=300}` renders as literal text. Keep each paragraph, list item and table cell on one line, since the editor reflows text.

<!-- BEGIN GENERATED flow-only: npm run generate:skills rewrites this block from syntaxRegistry.ts -->
Renders only in Flow, as plain text or code elsewhere (GitHub): Text color, Panels, Wikilinks, Embeds, Review comments, Table of contents, OFK diagrams (OpenFlowKit). Use them when readers work in Flow.
<!-- END GENERATED flow-only -->

<!-- BEGIN GENERATED syntax: npm run generate:skills rewrites this block from syntaxRegistry.ts -->
## Syntax

### Highlight

Mark the one or two key facts per section, such as a deadline or a number. Not for decoration or whole sentences.

```markdown
The release ships on <mark>March 3</mark>.
```

### Text color

Color a short status word, such as red for blocked. Use sparingly and pair it with the word itself.

```markdown
Status: <span style="color: #E53935">blocked</span>
```

### Line breaks in table cells

A table cell with several lines or a short list. A raw newline or an unescaped | breaks the table.

```markdown
| Step  | Details      |
| ----- | ------------ |
| Build | Run tests<br>Package VSIX |
```

### Panels

Side-by-side comparisons or status cards, 2 to 4 columns. Each cell is `:icon:<br>Title<br>Body`. Icons: a codicon (`:check:`, `:warning:`), `:icon[ph:rocket]:` for Phosphor (suffixes -thin, -light, -bold, -fill, -duotone) or `:icon[fa6-solid:house]:` for Font Awesome. Names: `flow_search_icons`.

```markdown
::: panels
| :check:<br>Option A<br>Ships this sprint | :warning:<br>Option B<br>Needs a security review | :icon[ph:rocket-bold]:<br>Option C<br>Launches behind a feature flag |
| ----------------- | ----------------------- | ------------------------------ |
:::
```

### Image sizing

When a screenshot or diagram is too large at its natural size. Otherwise use a plain ![alt](path) image.

```markdown
<img src="images/settings.png" alt="Settings panel" width="400" />
```

### Alerts

Risks, caveats, prerequisites and breaking changes. WARNING or CAUTION for anything that can lose data or break a build, NOTE or TIP for helpful asides, IMPORTANT for prerequisites.

```markdown
> [!WARNING]
> Back up the database before running the migration.
```

### Wikilinks

Links to other Markdown documents in this workspace. Use regular [text](url) links for external URLs.

```markdown
See [[architecture]] and [[release-process|the release guide]].
```

### Embeds

Point to a shared document, such as a glossary, instead of copying it; `![[doc-name|label]]` adds a label. On its own line it renders as a card with an Open action; inside a sentence it is a link chip.

```markdown
![[glossary]]
```

### HTML comments

Notes for authors and reviewers that should not render, such as TODOs or the source of a number.

```markdown
<!-- TODO: confirm the rollout date with the platform team -->
```

### Review comments

Feedback stored in the file for a reviewer or an AI agent. Resolve deletes it. Never put one in code.

```markdown
The release ships March 3. %% Dana: Confirm the date. %%
```

### Table of contents

Long documents, placed near the top. `level: N` is the deepest heading to list; the list is computed, so don't write it by hand.

````markdown
```toc
level: 3
```
````

### Task lists

Checklists, action items and acceptance criteria a reader will tick off in the editor.

```markdown
- [x] Write the migration
- [ ] Run it in staging
```

### Frontmatter

Document metadata (title, owner, status, tags, icon) at the very top of the file. `icon:` takes a codicon (`rocket`), `ph:rocket` or `fa6-solid:house`, unquoted. Names: `flow_search_icons`.

```markdown
---
title: Release plan
status: draft
icon: ph:rocket
---
```

### Mermaid diagrams

Small flowcharts, sequence and state diagrams, and any diagram read on GitHub (GitHub renders Mermaid, not OFK). Check the chart with `flow_validate_diagram` (kind `mermaid`).

````markdown
```mermaid
graph TD
  A[Request] --> B[Review]
```
````

### OFK diagrams (OpenFlowKit)

Architecture, C4 and cloud diagrams with icons (`aws/lambda`, `gcp/pubsub`, `tech/react`), groups or several views of one model; also flowchart, sequence, state, ERD, class, mindmap, gitgraph, chart and wireframe. Read the grammar with `flow_diagram_syntax` (kind `ofk`, optional `family`) before writing, and check the text with `flow_validate_diagram` (kind `ofk`) after. `ofk view="Title"` on the fence picks one view of a multi-view model. Keep a large or shared model in a `.ofk` file and link it alone on its line: `[Platform](arch/platform.ofk)`. Read an existing diagram with `flow_get_diagram`. Icon names: `flow_search_icons` (target `ofk`).

````markdown
```ofk
%% ofk 1
architecture right
User [person]
group AWS [aws/cloud] {
  API [aws/lambda]
  DB [aws/dynamodb]
}
User -> API : HTTPS
API -> DB : reads
```
````

## Flow-only blocks

Write the pointer or query yourself; never invent Excalidraw JSON, BPMN XML, DMN XML or form JSON bodies, and leave existing bodies unchanged. Tell readers to open the file in Flow.

### Linked spreadsheet

Syntax: ```` ```spreadsheet fence with YAML path: (an .xlsx or .csv file) and name: ````

Shows a workbook or CSV as a grid. Point to an existing file; don't paste data into the fence.

````markdown
```spreadsheet
path: ./data/budget.xlsx
name: Budget
```
````

### Drawing (Excalidraw)

Syntax: ```` ```drawing fence containing Excalidraw JSON, or a link alone on its line to an .excalidraw file ````

The user draws it from the slash menu; prefer the file link for anything beyond a small sketch. If the user asks you to add elements, give them `fontFamily: 6` (Nunito) and `roughness: 0`. For a diagram you write yourself, use OFK.

```markdown
[Login flow](diagrams/login.excalidraw)
```

### BPMN diagram

Syntax: ```` ```bpmn fence containing BPMN XML, or a link alone on its line to a .bpmn file ````

Model it from the slash menu. A fenced body ends with a cached `<!-- flow-preview: ... -->` comment; leave it unchanged.

```markdown
[Order process](diagrams/order.bpmn)
```

### DMN decision

Syntax: ```` ```dmn fence containing DMN 1.3 XML, or a link alone on its line to a .dmn file ````

Model it from the slash menu. A fenced body ends with a cached DRD `<!-- flow-preview: ... -->` comment; leave it as is.

```markdown
[Discount decision](diagrams/discount.dmn)
```

### Form

Syntax: ```` ```form fence containing a form-js JSON schema, or a link to a .form file ````

Designed from the slash menu; the block renders live in Flow.

```markdown
[Intake](intake.form)
```

## More supported syntax

- Hashtags: `#release`, `#team/platform`. The first character after `#` must be a letter, so `#123` and hex colors are not tags.
- File links: `[Setup](./setup.md)`, `[Setup](<./docs/my setup.md>)`. Wrap a path that contains spaces in `<>`.
- Images: `![Settings](images/settings.png "Settings panel")`, `![Settings](<images/my settings.png>)`, `<img src="images/settings.png" alt="Settings" width="400" height="300" />`. A title and `<>` paths are kept. `<img>` takes `width` and `height`.
- Table alignment: `:---`, `:---:` and `---:` in the separator row are kept on save.
- Nested tasks: A task list indented 2 spaces under a task item is kept on save.
- Inline and block HTML: `<kbd>Ctrl</kbd>`, `x<sup>2</sup>`, `<u>underlined</u>`. `<details>` with `<summary>` is kept too. Underline is always saved as `<u>`.

## Not supported

- Footnotes: `Text[^1]`, `[^1]: The note`. Kept verbatim on save, but not rendered as footnotes.
- Math: `$x^2$`, `$$y$$`. Kept as plain text; no math rendering.
- Highlight with `==`: `==text==`. Typing `==text==` in the editor converts it to `<mark>`, but in a file it stays literal text. Write `<mark>text</mark>`.
<!-- END GENERATED syntax -->

## Page breaks

A line containing only `\newpage` (blank line above and below) starts a new page in Page view and Word/PDF export. Use `\newpage`, never `---`, for pages; `---` stays a divider.

## Normalised on save

The editor saves an edited block in canonical form and keeps untouched blocks as written. Write the canonical form to keep diffs small:

<!-- BEGIN GENERATED normalisations: npm run generate:skills rewrites this block from syntaxRegistry.ts -->
`*` or `+` bullets → `-`; Setext headings (underlined with `===` or `---`) → ATX `#` headings; `1)` ordered lists → `1.`; Reference links → inline `[text](url)`; Autolinks `<url>` → `[url](url)`; `~~~` and indented code blocks → backtick fences; `[X]` → `[x]`; 4-space list nesting → 2 spaces; `~x~` → `~~x~~`; Bare URLs → `[url](url)`; Closing `#`s on a heading (`# Title #`) → `# Title`; Unpadded table cells → cells and separator dashes padded to the column width; `<br>` outside a table → `\` + newline; Backslash escapes that change nothing (`snake\_case`, `\[x\] text`, `2 \* 3`, as older versions wrote them) → the bare character; An even number of blank lines between blocks → one fewer (an odd number is kept).
<!-- END GENERATED normalisations -->

Prose characters, character references, needed escapes and hard breaks are kept as written.

## After writing

<!-- BEGIN GENERATED lint-rules: npm run generate:skills rewrites this block from syntaxRegistry.ts -->
After you create or edit a Markdown file, fix every Problems-panel entry with source `flow-markdown` (FM001 to FM010) in it; each carries its fix. The Flow tool `flow_validate_markdown` returns the same findings for a text, plus Mermaid and OFK blocks that fail to parse.
<!-- END GENERATED lint-rules -->
