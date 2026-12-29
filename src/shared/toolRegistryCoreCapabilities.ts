/** Capability data for the canonical tool registry (spec 247). */
import type { Capability } from "./toolRegistryModel";
import {
  DOC_PARAM,
  DRY,
  LIMIT_200,
  NOTE_FILE,
  OFFSET,
  WAIVER_SEMANTIC,
  WS,
} from "./toolRegistryModel";

export const CORE_CAPABILITIES = [
  {
    stem: "vault_overview",
    group: "Orient",
    summary: "Vault statistics, tag/property lists and optional vault context.",
    description:
      'Show knowledge-base statistics: doc, link, broken-link and orphan counts, tag and property totals, link density and index time. Start here to orient in an unfamiliar vault. Not for finding a specific doc — use search_docs for text or list_docs for tag/property filters. Inputs: include (optional: "tags" adds every tag with its doc count, "properties" adds each frontmatter key with counts and sample values, "context" adds vault instructions (AGENTS.md), the folder map and recently changed docs); workspace (optional). Returns one JSON object; read-only, writes nothing. Next step: search_docs or list_docs. Example: flow vault-overview --include tags,properties.',
    hints: "read",
    cli: true,
    mcp: true,
    lm: true,
    waivers: {},
    inputSchema: {
      type: "object",
      properties: {
        include: {
          type: "array",
          items: { type: "string" },
          enum: ["tags", "properties", "context"],
          description:
            'Lists/sections to add: "tags", "properties", "context" (default none).',
        },
        workspace: WS,
      },
    },
    output:
      "One object with documents, links, tags, properties, orphanDocuments, brokenLinks, linkDensity, generatedAt, plus tagList/propertyList/context when requested.",
    example: {
      cli: "flow vault-overview --include tags,properties",
      call: 'flow_vault_overview({ include: ["tags", "properties"] })',
    },
    next: "search-docs, list-docs",
    lmIcon: "$(graph)",
    lmDisplayName: "Flow: Vault Overview",
  },
  {
    stem: "search_docs",
    group: "Read",
    summary: "Full-text search over indexed docs, with snippets.",
    description:
      'Full-text search over indexed docs; returns matching paths with titles, snippets and total, with partial matches supported. Use for exact words or phrases in note text. For concepts whose wording you do not know use semantic_search (when available), and to filter by tag or frontmatter property use list_docs. Inputs: query (required), limit (default 20), offset (default 0), workspace (optional). Read-only; needs Settings → Index → Full-text search turned on in the editor (the result carries a note when it is off). Returns { query, total, results: [{ path, title, snippet }] }. Next step: get_doc on a result. Example: flow search-docs "launch checklist" --limit 10.',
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
          description: "Text to search for.",
        },
        limit: {
          type: "integer",
          default: 20,
          exclusiveMinimum: 0,
          description: "Maximum results (default 20).",
        },
        offset: OFFSET,
        workspace: WS,
      },
      required: ["query"],
    },
    output:
      "{ query, total, results: [{ path, title, snippet }] }; total counts every match before paging.",
    positionals: ["query"],
    example: {
      cli: 'flow search-docs "launch checklist" --limit 10',
      call: 'flow_search_docs({ query: "launch checklist", limit: 10 })',
    },
    next: "get-doc",
    lmIcon: "$(search)",
    lmDisplayName: "Flow: Search Docs",
  },
  {
    stem: "semantic_search",
    group: "Read",
    summary: "Meaning-based search over local embeddings.",
    description:
      'Meaning-based search over local embeddings, returning ranked docs; set expand to add 1-hop graph neighbours of the top hits. Use when wording is unknown or the question is conceptual; use search_docs for exact words and list_docs for tag/property filters. Inputs: query (required), limit 1–50 (default 10), expand (default false), workspace or workspaces (optional). Requires Settings → Index → Semantic search turned on in the editor and a built local index; the keyword half needs Settings → Index → Full-text search (without it only meaning matches are returned, with a note). The model downloads once, no vault content leaves the machine. Read-only. Next step: get_doc on a hit. Example call: flow_semantic_search({ query: "bringing a new teammate up to speed", limit: 5 }).',
    hints: "read",
    cli: false,
    mcp: false,
    lm: true,
    waivers: { cli: WAIVER_SEMANTIC, mcp: WAIVER_SEMANTIC },
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          minLength: 1,
          description: "Question or concept.",
        },
        limit: {
          type: "integer",
          default: 10,
          minimum: 1,
          maximum: 50,
          description: "Max results, 1–50 (default 10).",
        },
        expand: {
          type: "boolean",
          default: false,
          description:
            "Add 1-hop graph neighbours of the top 3 hits (default false).",
        },
        workspace: WS,
        workspaces: {
          type: "array",
          items: { type: "string" },
          description: "Several workspace roots (default: every open folder).",
        },
      },
      required: ["query"],
    },
    output:
      "Ranked docs with scores and snippets; expand adds graph neighbours.",
    example: {
      call: 'flow_semantic_search({ query: "bringing a new teammate up to speed", limit: 5 })',
    },
    next: "get-doc",
    lmIcon: "$(sparkle)",
    lmDisplayName: "Flow: Semantic Search",
  },
  {
    stem: "list_docs",
    group: "Read",
    summary: "List docs filtered by tag and/or frontmatter property.",
    description:
      "List docs, optionally only those with a tag and/or frontmatter property (and a value it contains, case-insensitive), with pagination. Use to browse or filter by metadata; it is not a text search — use search_docs for words. Discover tags and property keys with vault_overview (include tags/properties). Inputs: tag (with or without #), property, value (requires property), limit (default 50), offset (default 0), workspace (optional). total counts every match before paging; read-only. Next step: get_doc on a result. Example: flow list-docs --tag project --property status --value blocked.",
    hints: "read",
    cli: true,
    mcp: true,
    lm: true,
    waivers: {},
    inputSchema: {
      type: "object",
      properties: {
        tag: {
          type: "string",
          description: "Tag, with or without the # prefix.",
        },
        property: { type: "string", description: "Frontmatter property key." },
        value: {
          type: "string",
          description:
            "Text the property value must contain (case-insensitive; requires property).",
        },
        limit: {
          type: "integer",
          default: 50,
          exclusiveMinimum: 0,
          description: "Max results (default 50).",
        },
        offset: OFFSET,
        workspace: WS,
      },
    },
    output:
      "{ total, limit, offset, filter, results: [{ path, title, value? }] }.",
    example: {
      cli: "flow list-docs --tag project --property status --value blocked",
      call: 'flow_list_docs({ tag: "project", property: "status", value: "blocked" })',
    },
    next: "get-doc",
    lmIcon: "$(list-flat)",
    lmDisplayName: "Flow: List Docs",
  },
  {
    stem: "get_doc",
    group: "Read",
    summary: "One doc's metadata, content, links and backlinks.",
    description:
      'Show everything about one doc: tags with source, frontmatter properties, outgoing links (line, whether each resolves, #section target), backlinks, link counts, raw content and mtimeMs. Use before editing or to fetch mtimeMs for update_note/append_note. doc is the vault-relative path; a bare name or title works only when unique, otherwise the result lists matches to retry with. Missing doc returns found:false (CLI exit 1). Inputs: doc (required), workspace (optional). Read-only. Next step: update_note with expected_mtime. Example: flow get-doc "guides/launch-checklist.md".',
    hints: "read",
    cli: true,
    mcp: true,
    lm: true,
    waivers: {},
    inputSchema: {
      type: "object",
      properties: { doc: DOC_PARAM, workspace: WS },
      required: ["doc"],
    },
    output:
      "{ found, document: { path, title }, tags, properties, counts, outgoing, backlinks, content, mtimeMs }; missing/ambiguous is found:false.",
    positionals: ["doc"],
    example: {
      cli: 'flow get-doc "guides/launch-checklist.md"',
      call: 'flow_get_doc({ doc: "guides/launch-checklist.md" })',
    },
    next: "update-note, review-comments",
    lmIcon: "$(info)",
    lmDisplayName: "Flow: Get Doc",
  },
  {
    stem: "review_comments",
    group: "Read",
    summary:
      "List review annotations in one doc or vault-wide grouped by file.",
    description:
      'List review annotations (%% Author: comment %%) outside frontmatter and code. With doc: that doc\'s comments as { file, total, comments }. Without doc: every doc with open comments, grouped by file with counts ({ files: [{ file, total, comments }], totalFiles, totalComments }). Each comment has a per-call id (R1, R2...), kind (inline|block), 1-based line, author, text, exact raw source and a context hint. Missing doc returns found:false (CLI exit 1). Action contract (all surfaces): edit so each request is done; delete only a comment fully addressed, removing its whole %% … %% and nothing around it, using its exact raw text; leave unresolved comments in place and report per id; never edit code fences or %% ofk markers. Apply edits with update_note (mtime-guarded). Inputs: doc (optional; omit for vault-wide), limit (default 50), offset (default 0), workspace (optional). Read-only. Example: flow review-comments "team-handbook.md" or flow review-comments.',
    hints: "read",
    cli: true,
    mcp: true,
    lm: true,
    waivers: {},
    inputSchema: {
      type: "object",
      properties: {
        doc: {
          type: "string",
          minLength: 1,
          description:
            "Doc identifier; omit to list every doc with open comments grouped by file.",
        },
        limit: {
          type: "integer",
          default: 50,
          exclusiveMinimum: 0,
          description:
            "Max comments per doc, or max files in vault-wide mode (default 50).",
        },
        offset: {
          type: "integer",
          default: 0,
          minimum: 0,
          description:
            "Comments to skip in one-doc mode, or files to skip vault-wide (default 0).",
        },
        workspace: WS,
      },
    },
    output:
      "One doc: { file, total, comments }. Vault-wide: { files: [{ file, total, comments }], totalFiles, totalComments }.",
    positionals: ["doc"],
    example: {
      cli: 'flow review-comments "team-handbook.md"',
      call: "flow_review_comments({})",
    },
    next: "update-note",
    lmIcon: "$(comment)",
    lmDisplayName: "Flow: Review Comments",
  },
  {
    stem: "neighbourhood",
    group: "Read",
    summary: "Docs around a doc via links and shared tags.",
    description:
      'Show the docs around a doc: links in and out and shared tags, 1–3 hops (default 1), ranked by how they connect. Use to understand context before editing. For "what breaks if this changes" use blast_radius. Inputs: doc (required), depth 1–3 (default 1), limit (default 50), offset (default 0), workspace (optional). Read-only; missing or ambiguous docs return found:false (CLI exit 1). Next step: blast_radius or get_doc. Example: flow neighbourhood "q1-roadmap.md" --depth 2.',
    hints: "read",
    cli: true,
    mcp: true,
    lm: true,
    waivers: {},
    inputSchema: {
      type: "object",
      properties: {
        doc: DOC_PARAM,
        depth: {
          type: "integer",
          default: 1,
          minimum: 1,
          maximum: 3,
          description: "Link-hops to traverse, 1–3 (default 1).",
        },
        limit: {
          type: "integer",
          default: 50,
          exclusiveMinimum: 0,
          description: "Max results (default 50).",
        },
        offset: OFFSET,
        workspace: WS,
      },
      required: ["doc"],
    },
    output:
      "{ doc, found, total, results: [{ path, title, score, linkType, reasons? }] }.",
    positionals: ["doc"],
    example: {
      cli: 'flow neighbourhood "q1-roadmap.md" --depth 2',
      call: 'flow_neighbourhood({ doc: "q1-roadmap.md", depth: 2 })',
    },
    next: "blast-radius, get-doc",
    lmIcon: "$(type-hierarchy)",
    lmDisplayName: "Flow: Neighbourhood",
  },
  {
    stem: "blast_radius",
    group: "Read",
    summary: "Docs affected if a doc changes, by reverse links.",
    description:
      'List the docs affected if a doc changes: everything that links to it, up to 3 hops (default 2). Call after editing to find what else may need updating. For outgoing context use neighbourhood. Inputs: doc (required), depth 1–3 (default 2), limit (default 50), offset (default 0), workspace (optional). Read-only; missing or ambiguous docs return found:false (CLI exit 1). Next step: get_doc on affected docs. Example: flow blast-radius "website-redesign.md".',
    hints: "read",
    cli: true,
    mcp: true,
    lm: true,
    waivers: {},
    inputSchema: {
      type: "object",
      properties: {
        doc: DOC_PARAM,
        depth: {
          type: "integer",
          default: 2,
          minimum: 1,
          maximum: 3,
          description: "Link-hops to traverse, 1–3 (default 2).",
        },
        limit: {
          type: "integer",
          default: 50,
          exclusiveMinimum: 0,
          description: "Max results (default 50).",
        },
        offset: OFFSET,
        workspace: WS,
      },
      required: ["doc"],
    },
    output: "{ doc, found, total, results: [{ path, title, depth, score }] }.",
    positionals: ["doc"],
    example: {
      cli: 'flow blast-radius "website-redesign.md"',
      call: 'flow_blast_radius({ doc: "website-redesign.md" })',
    },
    next: "get-doc",
    lmIcon: "$(zap)",
    lmDisplayName: "Flow: Blast Radius",
  },
  {
    stem: "find_issues",
    group: "Graph health",
    summary: "Broken links, isolated/unlinked docs and diagram errors.",
    description:
      "Find problems across the knowledge base by kind: broken_links (links whose target doc, file or heading does not exist), isolated_docs (no links in or out and no tags; include_similarity_hints adds likely relatives), unlinked_docs (no links in or out regardless of tags), diagrams (mermaid/ofk/excalidraw syntax or layout errors with file and line). Use for vault health audits; read-only. Inputs: kind (required), include_similarity_hints (isolated_docs only; CLI --hints), limit (default 200), offset (default 0), workspace (optional). Next steps: suggest_links then add_related_link for orphans; fix_broken_link for broken links; validate_diagram for a diagram. Example: flow find-issues --kind isolated_docs --hints.",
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
          enum: ["broken_links", "isolated_docs", "unlinked_docs", "diagrams"],
          description:
            '"broken_links" | "isolated_docs" | "unlinked_docs" | "diagrams".',
        },
        include_similarity_hints: {
          type: "boolean",
          default: false,
          description:
            "isolated_docs only: add docs with similar names as hints.",
        },
        limit: LIMIT_200,
        offset: OFFSET,
        workspace: WS,
      },
      required: ["kind"],
    },
    output:
      "{ kind, total, results } — rows vary by kind (broken link source/target/line; orphan path/title/similarityHints; unlinked path/title/tags; diagram path/line/diagram/message/hint).",
    cliFlags: { include_similarity_hints: "hints" },
    example: {
      cli: "flow find-issues --kind isolated_docs --hints",
      call: 'flow_find_issues({ kind: "isolated_docs", include_similarity_hints: true })',
    },
    next: "suggest-links, add-related-link, fix-broken-link",
    lmIcon: "$(warning)",
    lmDisplayName: "Flow: Find Issues",
  },
  {
    stem: "suggest_links",
    group: "Graph health",
    summary: "Ranked candidate docs to link from or to a doc.",
    description:
      'Rank candidate docs to link from or to a doc, with reasons (shared tags, similar title/stem words, co-citation) and score. The orphan-repair middle step: find_issues isolated_docs -> suggest_links -> add_related_link. Not full-text search; already-linked docs are excluded. Inputs: doc (required), limit (default 5), offset (default 0), workspace (optional). Read-only; missing or ambiguous docs return found:false (CLI exit 1). Next step: add_related_link with the chosen target. Example: flow suggest-links "orphan.md".',
    hints: "read",
    cli: true,
    mcp: true,
    lm: true,
    waivers: {},
    inputSchema: {
      type: "object",
      properties: {
        doc: DOC_PARAM,
        limit: {
          type: "integer",
          default: 5,
          exclusiveMinimum: 0,
          description: "Max candidates (default 5).",
        },
        offset: OFFSET,
        workspace: WS,
      },
      required: ["doc"],
    },
    output:
      "{ doc, found, total, candidates: [{ path, title, score, reasons }] }.",
    positionals: ["doc"],
    example: {
      cli: 'flow suggest-links "orphan.md"',
      call: 'flow_suggest_links({ doc: "orphan.md" })',
    },
    next: "add-related-link",
    lmIcon: "$(link)",
    lmDisplayName: "Flow: Suggest Links",
  },
  {
    stem: "fix_broken_link",
    group: "Write",
    summary: "Rewrite links to a missing target in one file.",
    description:
      'Rewrite every wikilink or Markdown link to a missing target in one file so it points at an existing note, preserving alias, heading and embed syntax. Find candidates with find_issues (kind broken_links) and search_docs first. Inputs: file (required), target (required, without brackets), replacement (required, an existing note/file), dry_run (default false; CLI --dry-run), workspace (optional). Safety: dry_run previews the exact rewrite; writes one Markdown file atomically and refuses paths outside the vault or ignored by Link Guardian. Returns { file, summary, dryRun?, preview? }; refused writes exit 1. Next step: find_issues to confirm none remain. Example: flow fix-broken-link --file a.md --target "Old Name" --replacement "New Name" --dry-run.',
    hints: "destructive",
    cli: true,
    mcp: true,
    lm: true,
    waivers: {},
    inputSchema: {
      type: "object",
      properties: {
        file: NOTE_FILE,
        target: {
          type: "string",
          minLength: 1,
          description: "The broken link target, without brackets.",
        },
        replacement: {
          type: "string",
          minLength: 1,
          description:
            "The existing note to link to instead, without brackets.",
        },
        dry_run: DRY,
        workspace: WS,
      },
      required: ["file", "target", "replacement"],
    },
    output:
      "{ file, summary, dryRun?, preview? }; dry_run returns the exact rewritten file.",
    example: {
      cli: 'flow fix-broken-link --file a.md --target "Old Name" --replacement "New Name" --dry-run',
      call: 'flow_fix_broken_link({ file: "a.md", target: "Old Name", replacement: "New Name", dry_run: true })',
    },
    next: "find-issues",
    lmIcon: "$(wrench)",
    lmDisplayName: "Flow: Fix Broken Link",
  },
  {
    stem: "add_related_link",
    group: "Write",
    summary: "Add a wikilink under ## Related; idempotent.",
    description:
      'Add a wikilink under the doc\'s ## Related section (created when absent); idempotent — adding an existing link is a no-op success. The orphan-repair write step after suggest_links. Inputs: file (source note, required), target (existing note, required), alias (optional), heading (optional target heading), dry_run (default false; CLI --dry-run), workspace (optional). Safety: dry_run previews the exact result; writes one Markdown file atomically; refuses outside-vault paths. Returns { file, summary, changed, dryRun?, preview? }; refused writes exit 1. Next step: get_doc to confirm the link. Example: flow add-related-link --file orphan.md --target "Team Handbook" --dry-run.',
    hints: "additive",
    cli: true,
    mcp: true,
    lm: true,
    waivers: {},
    inputSchema: {
      type: "object",
      properties: {
        file: NOTE_FILE,
        target: {
          type: "string",
          minLength: 1,
          description:
            "Existing note to link to (unique name or vault-relative path).",
        },
        alias: { type: "string", description: "Optional link alias." },
        heading: {
          type: "string",
          description: "Optional target heading anchor.",
        },
        dry_run: DRY,
        workspace: WS,
      },
      required: ["file", "target"],
    },
    output:
      "{ file, summary, changed, dryRun?, preview? }; changed:false when the link already exists.",
    example: {
      cli: 'flow add-related-link --file orphan.md --target "Team Handbook" --dry-run',
      call: 'flow_add_related_link({ file: "orphan.md", target: "Team Handbook", dry_run: true })',
    },
    next: "get-doc, suggest-links",
    lmIcon: "$(link)",
    lmDisplayName: "Flow: Add Related Link",
  },
] as const satisfies readonly Capability[];
