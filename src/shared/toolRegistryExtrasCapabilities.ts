/** Capability data for the canonical tool registry (spec 247). */
import type { Capability } from "./toolRegistryModel";
import {
  CONTENT_CHANNELS,
  DRY,
  NOTE_FILE,
  WAIVER_EDITOR,
  WAIVER_INDEX,
  WAIVER_PROCESS,
  WAIVER_SESSION,
  WS,
} from "./toolRegistryModel";

export const EXTRA_CAPABILITIES = [
  {
    stem: "add_tag",
    group: "Write",
    summary: "Add a frontmatter tag once.",
    description:
      "Add a tag to frontmatter tags once, creating frontmatter when absent; duplicate checks are case-insensitive across frontmatter and inline #tags. Use for metadata changes; for arbitrary frontmatter keys use set_property. Inputs: file (required), tag (required, one word, with or without #), dry_run (default false; CLI --dry-run), workspace (optional). Safety: dry_run previews the exact result; writes one Markdown file atomically; refuses spaces and paths outside the vault. Next step: list_docs --tag to see tagged docs. Example: flow add-tag --file a.md --tag project.",
    hints: "additive",
    cli: true,
    mcp: true,
    lm: true,
    waivers: {},
    inputSchema: {
      type: "object",
      properties: {
        file: NOTE_FILE,
        tag: {
          type: "string",
          minLength: 1,
          description: "The tag, one word, with or without the # prefix.",
        },
        dry_run: DRY,
        workspace: WS,
      },
      required: ["file", "tag"],
    },
    output: "{ file, summary, dryRun?, preview? }.",
    example: {
      cli: "flow add-tag --file a.md --tag project",
      call: 'flow_add_tag({ file: "a.md", tag: "project" })',
    },
    next: "list-docs, set-property",
    lmIcon: "$(tag)",
    lmDisplayName: "Flow: Add Tag",
  },
  {
    stem: "set_property",
    group: "Write",
    summary: "Set one frontmatter property (replaces its value).",
    description:
      "Set one frontmatter property, replacing its value; creates frontmatter when absent. Values are written safely as YAML strings (ambiguous scalars quoted). Use for one key; use add_tag for tags. Inputs: file (required), key (required), value (required), dry_run (default false; CLI --dry-run), workspace (optional). Safety: dry_run previews the old→new change; writes one Markdown file atomically; refuses outside-vault paths. Next step: list_docs --property to verify. Example: flow set-property --file a.md --key status --value blocked.",
    hints: "destructive",
    cli: true,
    mcp: true,
    lm: true,
    waivers: {},
    inputSchema: {
      type: "object",
      properties: {
        file: NOTE_FILE,
        key: {
          type: "string",
          minLength: 1,
          description: "The property name.",
        },
        value: { type: "string", description: "The new value." },
        dry_run: DRY,
        workspace: WS,
      },
      required: ["file", "key", "value"],
    },
    output: "{ file, summary, dryRun?, preview? }.",
    example: {
      cli: "flow set-property --file a.md --key status --value blocked",
      call: 'flow_set_property({ file: "a.md", key: "status", value: "blocked" })',
    },
    next: "list-docs, get-doc",
    lmIcon: "$(symbol-property)",
    lmDisplayName: "Flow: Set Property",
  },
  {
    stem: "create_note",
    group: "Write",
    summary:
      "Create a new note from content, template or type; never overwrites.",
    description:
      'Create a new Markdown note from content, from a template note with {{title}} filled, or both (template then content appended); optional type. Never overwrites — an existing path is an error. Use content for full Markdown, template for a standard structure, and type (or title) for Flow\'s default frontmatter and H1 when no content/template is supplied. Inputs: path (required, workspace-relative; .md appended when missing), content (optional; CLI also --from-file/--stdin), template (optional workspace-relative note), title (optional; default file stem), type (optional; default Note), dry_run (default false; CLI --dry-run), workspace (optional). Safety: dry_run previews path and rendered content; creates missing folders; atomic create (temp file + exclusive publish) refuses overwrites; refuses non-Markdown paths and escapes. Next step: get_doc on the new note. Example: flow create-note --path "guides/new-guide.md" --template "templates/guide.md" --title "New Guide".',
    hints: "create",
    cli: true,
    mcp: true,
    lm: true,
    waivers: {},
    inputSchema: {
      type: "object",
      properties: {
        path: {
          type: "string",
          minLength: 1,
          description:
            "Workspace-relative path of the new note (.md is added when missing).",
        },
        content: {
          type: "string",
          description:
            "Full Markdown content; with a template it is appended after the rendered template.",
        },
        template: {
          type: "string",
          description:
            "Workspace-relative path of a template note with {{title}} (optional).",
        },
        title: {
          type: "string",
          description: "Title for {{title}} / H1. Defaults to the file name.",
        },
        type: {
          type: "string",
          default: "Note",
          description:
            "Default note type for generated frontmatter when no content/template is supplied.",
        },
        dry_run: DRY,
        workspace: WS,
      },
      required: ["path"],
    },
    output:
      "{ file, absolutePath?, summary, mtimeMs?, dryRun?, preview?, changed? }.",
    cliOnlyFlags: CONTENT_CHANNELS,
    example: {
      cli: 'flow create-note --path "guides/new-guide.md" --template "templates/guide.md" --title "New Guide"',
      call: 'flow_create_note({ path: "guides/new-guide.md", template: "templates/guide.md", title: "New Guide" })',
    },
    next: "get-doc, append-note",
    lmIcon: "$(new-file)",
    lmDisplayName: "Flow: Create Note",
  },
  {
    stem: "update_note",
    group: "Write",
    summary: "Replace a note's full content with an mtime guard.",
    description:
      "Replace a note's full content, guarded by expected_mtime (the mtimeMs from get_doc): if the file changed on disk since, the write refuses instead of clobbering. Use for applying review comments or large rewrites; use append_note to add to the end. Inputs: file (required), content (required; CLI also --from-file/--stdin), expected_mtime (optional ms), dry_run (default false; CLI --dry-run), workspace (optional). Safety: dry_run previews a diff summary; atomic temp-file+rename write preserving file mode; refuses on mtime mismatch, outside-vault paths or read-only files. Returns { file, summary, changed, mtimeMs?, dryRun?, preview? }; refused writes exit 1. Next step: get_doc or review_comments to re-check. Example: flow update-note --file a.md --expected-mtime 1735689600000 --from-file new.md.",
    hints: "destructive",
    cli: true,
    mcp: true,
    lm: true,
    waivers: {},
    inputSchema: {
      type: "object",
      properties: {
        file: NOTE_FILE,
        content: {
          type: "string",
          description: "New full Markdown content (frontmatter + body).",
        },
        expected_mtime: {
          type: "number",
          minimum: 0,
          description:
            "Last-seen mtimeMs from get_doc; refuses if the file changed.",
        },
        dry_run: DRY,
        workspace: WS,
      },
      required: ["file", "content"],
    },
    output: "{ file, summary, changed, mtimeMs?, dryRun?, preview? }.",
    cliOnlyFlags: CONTENT_CHANNELS,
    example: {
      cli: "flow update-note --file a.md --expected-mtime 1735689600000 --from-file new.md",
      call: 'flow_update_note({ file: "a.md", content: "# Launch Checklist\\n", expected_mtime: 1735689600000 })',
    },
    next: "get-doc, review-comments",
    lmIcon: "$(edit)",
    lmDisplayName: "Flow: Update Note",
  },
  {
    stem: "append_note",
    group: "Write",
    summary: "Append content to an existing note with an mtime guard.",
    description:
      'Append content to the end of an existing note; missing files are an error (use create_note to create). Mtime-guarded like update_note. Inputs: file (required), content (required; CLI also --from-file/--stdin), expected_mtime (optional ms), dry_run (default false; CLI --dry-run), workspace (optional). Safety: dry_run previews the result; atomic temp-file+rename write preserving file mode; refuses on mtime mismatch and paths outside the vault. Returns { file, summary, changed, mtimeMs?, dryRun?, preview? }; refused writes exit 1. Next step: get_doc to verify the result. Example: flow append-note --file "launch-checklist.md" --content "- [ ] Book venue".',
    hints: "additive-nonidempotent",
    cli: true,
    mcp: true,
    lm: true,
    waivers: {},
    inputSchema: {
      type: "object",
      properties: {
        file: NOTE_FILE,
        content: {
          type: "string",
          description: "Markdown to append verbatim.",
        },
        expected_mtime: {
          type: "number",
          minimum: 0,
          description:
            "Last-seen mtimeMs from get_doc; refuses if the file changed.",
        },
        dry_run: DRY,
        workspace: WS,
      },
      required: ["file", "content"],
    },
    output: "{ file, summary, changed, mtimeMs?, dryRun?, preview? }.",
    cliOnlyFlags: CONTENT_CHANNELS,
    example: {
      cli: 'flow append-note --file "launch-checklist.md" --content "- [ ] Book venue"',
      call: 'flow_append_note({ file: "launch-checklist.md", content: "- [ ] Book venue" })',
    },
    next: "get-doc, update-note",
    lmIcon: "$(add)",
    lmDisplayName: "Flow: Append Note",
  },
  {
    stem: "validate_markdown",
    group: "Diagrams",
    summary: "Check Markdown text for syntax Flow would mis-render.",
    description:
      'Check Markdown text (pass content, not a path) for syntax Flow would render literally or lose: ==highlight==, unclosed ::: panels/comments/fences, unknown alerts/icons, mermaid/ofk block errors. Returns line-numbered issues (1-based line/column) with a suggested fix each, or "No issues found.". Read-only: reads/writes no files and needs no workspace. Inputs: content (required; CLI also --file or --stdin). Exit 1 when issues are found. Next step: fix and re-validate, or validate_diagram for one diagram. Example: flow validate-markdown --file draft.md.',
    hints: "read",
    cli: true,
    mcp: true,
    lm: true,
    waivers: {},
    inputSchema: {
      type: "object",
      properties: {
        content: {
          type: "string",
          description:
            "Markdown text to check (pass the full contents, not a path).",
        },
      },
      required: ["content"],
    },
    output:
      "{ issues: [{ code, line, column, endColumn, message, fix }], summary }.",
    cliOnlyFlags: [
      {
        name: "file",
        kind: "value",
        description: "Read the Markdown text from a file.",
      },
      {
        name: "stdin",
        kind: "boolean",
        description: "Read the Markdown text from standard input.",
      },
    ],
    example: {
      cli: "flow validate-markdown --file draft.md",
      call: 'flow_validate_markdown({ content: "# Launch Checklist\\n\\n==Ship==\\n" })',
    },
    next: "validate-diagram, diagram-syntax",
    lmIcon: "$(checklist)",
    lmDisplayName: "Flow: Validate Markdown",
  },
  {
    stem: "validate_diagram",
    group: "Diagrams",
    summary: "Check one diagram's source before writing it.",
    description:
      "Check one diagram before you write it: kind mermaid|excalidraw|ofk|d2|dot, source without fences. Syntax/layout only — a parsing chart can still fail drawing. d2/dot render via the registered CLI, returning stderr diagnostics or a not-installed error. Read-only; needs no workspace. Inputs: kind (required), source (required; CLI also --file). Returns { kind, valid, diagramType, issues } with line/rule/message and optional code/hint. Exit 1 when invalid. Next step: fix and re-run, or diagram_syntax for reference. Example: flow validate-diagram --kind mermaid --file chart.mmd.",
    hints: "read",
    cli: true,
    mcp: true,
    lm: true,
    waivers: {},
    inputSchema: {
      type: "object",
      properties: {
        kind: {
          type: "string",
          enum: ["mermaid", "excalidraw", "ofk", "d2", "dot"],
          description: '"mermaid" | "excalidraw" | "ofk" | "d2" | "dot".',
        },
        source: {
          type: "string",
          description: "The chart source or drawing JSON, not a file path.",
        },
      },
      required: ["kind", "source"],
    },
    output:
      "{ kind, valid, diagramType, issues: [{ line, rule, message, code?, hint? }] }.",
    cliOnlyFlags: [
      {
        name: "file",
        kind: "value",
        description: "Read the diagram source from a file.",
      },
    ],
    example: {
      cli: "flow validate-diagram --kind mermaid --file chart.mmd",
      call: 'flow_validate_diagram({ kind: "mermaid", source: "flowchart LR\\n  A --> B" })',
    },
    next: "diagram-syntax, get-diagram",
    lmIcon: "$(pass)",
    lmDisplayName: "Flow: Validate Diagram",
  },
  {
    stem: "get_diagram",
    group: "Diagrams",
    summary: "Read a drawing or OFK/D2/DOT diagram as summary or SVG.",
    description:
      'Read an Excalidraw/OFK/D2/DOT diagram: a file, or the index-th block in a doc. format summary (default) gives shapes+labels, connections from→to, views/elements/relations; format svg returns rendered SVG (d2/dot render via the registered CLI). Mermaid is not a drawing — read its source. Inputs: path (required), index (1-based block, default 1), format summary|svg (default summary), kind drawing|ofk|d2|dot (default drawing), view (OFK view title), workspace (optional). Read-only. Next step: validate_diagram before editing. Example: flow get-diagram --path "architecture.ofk" --format summary.',
    hints: "read",
    cli: true,
    mcp: true,
    lm: true,
    waivers: {},
    inputSchema: {
      type: "object",
      properties: {
        path: {
          type: "string",
          minLength: 1,
          description:
            "Workspace-relative path of a .excalidraw/.ofk/.d2/.dot file or a doc.",
        },
        index: {
          type: "integer",
          default: 1,
          exclusiveMinimum: 0,
          description: "For a doc: which block, 1-based (default 1).",
        },
        format: {
          type: "string",
          default: "summary",
          enum: ["summary", "svg"],
          description: '"summary" (default) | "svg".',
        },
        kind: {
          type: "string",
          default: "drawing",
          enum: ["drawing", "ofk", "d2", "dot"],
          description:
            'For a doc: which blocks "index" counts, "drawing" (default) | "ofk" | "d2" | "dot".',
        },
        view: {
          type: "string",
          description:
            "OFK only: the view's title (default: the block's view, else the first).",
        },
        workspace: WS,
      },
      required: ["path"],
    },
    output:
      "{ path, index, kind, ...summary } or { path, index, kind, svg }; D2/DOT summary returns its source.",
    example: {
      cli: 'flow get-diagram --path "architecture.ofk" --format summary',
      call: 'flow_get_diagram({ path: "architecture.ofk", format: "summary" })',
    },
    next: "validate-diagram",
    lmIcon: "$(symbol-misc)",
    lmDisplayName: "Flow: Get Diagram",
  },
  {
    stem: "search_icons",
    group: "Diagrams",
    summary: "Find icon names for Markdown panels/frontmatter or OFK.",
    description:
      "Find icon names instead of guessing: target markdown (codicon, Phosphor ph, Font Awesome fa6 panel and frontmatter text) or ofk (aws/azure/gcp/cncf/tech/tabler [icon: ...] strings). Ranked exact → prefix → contains → keyword. Read-only; needs no workspace. Inputs: query (required), target markdown|ofk (required), set (optional), limit (default 20, max 100). Next step: paste the panel/frontmatter/icon text, then validate_markdown or validate_diagram. Example: flow search-icons rocket --target markdown.",
    hints: "read",
    cli: true,
    mcp: true,
    lm: true,
    waivers: {},
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          minLength: 1,
          description: 'A name or word to look for, e.g. "rocket" or "lambda".',
        },
        target: {
          type: "string",
          enum: ["markdown", "ofk"],
          description:
            '"markdown" (panels, frontmatter) or "ofk" (ofk diagrams).',
        },
        set: {
          type: "string",
          description:
            "Only this set: markdown codicon, ph, fa6-solid, fa6-regular, fa6-brands; ofk aws, azure, cncf, gcp, tech, tabler (optional).",
        },
        limit: {
          type: "integer",
          default: 20,
          description: "Maximum results (default 20, max 100).",
        },
      },
      required: ["query", "target"],
    },
    output:
      "{ target, query, set, total, results, message? } with panel/frontmatter or [icon: ...] forms.",
    positionals: ["query"],
    example: {
      cli: "flow search-icons rocket --target markdown",
      call: 'flow_search_icons({ query: "rocket", target: "markdown" })',
    },
    next: "validate-markdown, validate-diagram",
    lmIcon: "$(search)",
    lmDisplayName: "Flow: Search Icons",
  },
  {
    stem: "diagram_syntax",
    group: "Diagrams",
    summary: "OFK grammar reference, or a D2/DOT example.",
    description:
      'Return the OFK grammar reference (whole, or one family section) to read before writing an ofk block or .ofk file; kind d2|dot returns a short example and validation tip. Read-only; needs no workspace. Inputs: kind ofk|d2|dot (required), family (optional, e.g. "flowchart" or "architecture"). Next step: write the diagram, then validate_diagram. Example: flow diagram-syntax --kind ofk --family architecture.',
    hints: "read",
    cli: true,
    mcp: true,
    lm: true,
    waivers: {},
    inputSchema: {
      type: "object",
      properties: {
        kind: {
          type: "string",
          enum: ["ofk", "d2", "dot"],
          description: '"ofk" | "d2" | "dot".',
        },
        family: {
          type: "string",
          description:
            'A family such as "flowchart" or "architecture" (default: all).',
        },
      },
      required: ["kind"],
    },
    output: "{ kind, family, text } — the grammar section or short example.",
    example: {
      cli: "flow diagram-syntax --kind ofk --family architecture",
      call: 'flow_diagram_syntax({ kind: "ofk", family: "architecture" })',
    },
    next: "validate-diagram",
    lmIcon: "$(book)",
    lmDisplayName: "Flow: Diagram Syntax",
  },
  {
    stem: "editor_context",
    group: "Session",
    summary: "What the user is looking at in the Flow editor.",
    description: `What the user is looking at in the Flow editor: active doc path, selected text and block, heading path, cursor line and the doc's 1-hop neighbours. Call when the user says "this", "here" or "the selection". Returns a clear "no active Flow editor" result when none is open or state is stale. Inputs: workspace (optional). Read-only; VS Code editor state only (LM surface). Next step: get_doc on the active path or update_note to apply edits. Example call: flow_editor_context({ workspace: "/vault" }).`,
    hints: "read",
    cli: false,
    mcp: false,
    lm: true,
    waivers: { cli: WAIVER_EDITOR, mcp: WAIVER_EDITOR },
    inputSchema: {
      type: "object",
      properties: { workspace: WS },
    },
    output:
      "{ active: true, file, path, headingPath, cursorLine, selection?, block?, neighbours } or { active: false, message }.",
    example: {
      call: 'flow_editor_context({ workspace: "/vault" })',
    },
    next: "get-doc, update-note",
    lmIcon: "$(selection)",
    lmDisplayName: "Flow: Editor Context",
  },
  {
    stem: "attach_vault",
    group: "Session",
    summary: "Attach a local folder to the MCP session.",
    description:
      'Attach an existing local folder to this MCP session so other tools can address it; session-only and does not change the active vault or initialize Git. Repeat or nested attaches error (not idempotent). Inputs: path (required folder), label (optional display name). Next step: list_vaults, or pass workspace to a tool. Example call: flow_attach_vault({ path: "/vault", label: "Handbook" }).',
    hints: "attach",
    cli: false,
    mcp: true,
    lm: false,
    waivers: { cli: WAIVER_SESSION, lm: WAIVER_SESSION },
    inputSchema: {
      type: "object",
      properties: {
        path: {
          type: "string",
          minLength: 1,
          description:
            "Absolute path (or cwd-relative path) to an existing local folder.",
        },
        label: { type: "string", description: "Optional display label." },
      },
      required: ["path"],
    },
    output: "{ path, label } — the real attached folder path and its label.",
    example: {
      call: 'flow_attach_vault({ path: "/vault", label: "Handbook" })',
    },
    next: "list-vaults",
    lmIcon: "$(folder-opened)",
    lmDisplayName: "Flow: Attach Vault",
  },
  {
    stem: "list_vaults",
    group: "Session",
    summary: "List vaults attached to this MCP session.",
    description:
      "List the vaults attached to this MCP session, with display labels, doc counts and whether AGENTS.md instructions exist. Read-only. Inputs: none. Next step: attach_vault to add another vault or pass workspace on a tool call. Example call: flow_list_vaults({}).",
    hints: "read",
    cli: false,
    mcp: true,
    lm: false,
    waivers: { cli: WAIVER_SESSION, lm: WAIVER_SESSION },
    inputSchema: { type: "object", properties: {} },
    output:
      "{ vaults: [{ path, label, documentCount, agentInstructionsPath, hasAgentInstructions }] }.",
    example: { call: "flow_list_vaults({})" },
    next: "attach-vault",
    lmIcon: "$(list-tree)",
    lmDisplayName: "Flow: List Vaults",
  },
  {
    stem: "index_vault",
    group: "Session",
    summary: "Build or refresh the vault index explicitly.",
    description:
      "Build or refresh the vault index explicitly. Every CLI command checks freshness automatically; use this in scripts or CI after bulk external edits, or pass force to rebuild from scratch. Inputs: force (default false), workspace (optional). Writes only Flow's CLI cache, never vault notes. Returns { workspace, documents, links, brokenLinks, orphans, generated, reindexed }. Next step: vault_overview or find_issues. Example: flow index-vault.",
    hints: "additive",
    cli: true,
    mcp: false,
    lm: false,
    waivers: { mcp: WAIVER_INDEX, lm: WAIVER_INDEX },
    inputSchema: {
      type: "object",
      properties: {
        force: {
          type: "boolean",
          default: false,
          description: "Rebuild the index from scratch (default false).",
        },
        workspace: WS,
      },
    },
    output:
      "{ workspace, documents, links, brokenLinks, orphans, generated, reindexed }.",
    example: { cli: "flow index-vault" },
    next: "vault-overview, find-issues",
    lmIcon: "$(refresh)",
    lmDisplayName: "Flow: Index Vault",
  },
  {
    stem: "mcp_server",
    group: "Session",
    summary: "Start the stdio MCP server (not a tool).",
    description:
      "Start the stdio MCP server for external agents (JSON-RPC 2.0 over newline-delimited stdin/stdout), exposing the 24 MCP tools in this registry. Not itself a tool: it is the process entry point. Inputs: workspace (optional default vault). Register it from VS Code with Flow: Connect agents (MCP) or add `flow mcp` to an MCP client config. Example: flow mcp --workspace .",
    hints: null,
    cli: true,
    mcp: false,
    lm: false,
    waivers: { mcp: WAIVER_PROCESS, lm: WAIVER_PROCESS },
    inputSchema: {
      type: "object",
      properties: { workspace: WS },
    },
    output:
      "Runs until stdin closes; speaks MCP JSON-RPC (initialize, ping, tools/list, tools/call).",
    cliCommand: "mcp",
    example: { cli: "flow mcp --workspace ." },
    next: "vault-overview",
    lmIcon: "$(server)",
    lmDisplayName: "Flow: MCP Server",
  },
  {
    stem: "doctor",
    group: "Orient",
    summary:
      "Diagnose Flow CLI, Node, git, diagram and export tools with fixes.",
    description:
      "Check the local Flow environment and report each tool with its status (ok, warn or missing), version/path, what it enables and exact install or repair commands for macOS, Windows and Linux. Checks Flow CLI version and PATH resolution, Node >= 22, git, mmdc, d2, dot, draw.io, Excalidraw CLI, LibreOffice, Chrome/Chromium/Edge and workspace/vault detection. Read-only: never installs anything and has no --fix. Inputs: none. Returns a stable versioned JSON report (schemaVersion 1) with checks, summary, docsUrl and per-OS fixes. Exit code 0 when every core check (Flow CLI, Node, git) is ok, 1 when a core check fails; missing optional tools only warn. Next step: run the listed fix command, then doctor again. Example: flow doctor --json.",
    hints: "read",
    cli: true,
    mcp: true,
    lm: true,
    waivers: {},
    inputSchema: { type: "object", properties: {} },
    output:
      "{ schemaVersion: 1, cli: { version, build }, platform, ok, exitCode, summary, docsUrl, installer, checks: [{ id, label, core, status, version?, path?, detail, enables, fix, fixes, docsUrl? }] }.",
    example: {
      cli: "flow doctor --json",
      call: "flow_doctor({})",
    },
    next: "help",
    lmIcon: "$(stethoscope)",
    lmDisplayName: "Flow: Doctor",
  },
] as const satisfies readonly Capability[];
