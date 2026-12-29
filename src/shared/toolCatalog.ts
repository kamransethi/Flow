/**
 * One catalog for every flow_* tool (spec 176): names, LM display metadata,
 * descriptions, annotations and zod input schemas (ADR 0016).
 *
 * The generator (`scripts/generate-lm-tools.js`) renders
 * `package.json` `contributes.languageModelTools` from this file, and the LM
 * handler map keys on `ToolName`. The CLI MCP adapter keeps its own separate
 * tool specs (23 tools vs 19 here), and both surfaces share annotation presets
 * from `./toolHints`. Add or change a tool here and regenerate; never
 * hand-edit the contributions. The annotations stay catalog-side: VS Code's
 * `languageModelTools` contribution schema rejects extra keys, so the
 * generator and `package.json` carry no annotation fields (spec 232, D2).
 *
 * Kept pure and shared: no vscode, no host imports.
 */
import { z } from "zod";
import { FULL_TEXT_SEARCH_TOOL_NOTE } from "./fullTextSearch";
import { PRODUCT } from "./productIdentity";
import { SEMANTIC_SEARCH_TOOL_DESCRIPTION } from "./semanticModel";
import {
  ADDITIVE_WRITE_ANNOTATIONS,
  CREATE_ANNOTATIONS,
  DESTRUCTIVE_WRITE_ANNOTATIONS,
  READ_ONLY_ANNOTATIONS,
  type ToolAnnotations,
} from "./toolHints";
import {
  CLI_DIAGRAM_FORMAT_IDS,
  VALIDATE_DIAGRAM_KIND_IDS,
} from "./diagramRegistry.generated";

export type { ToolAnnotations };

export interface ToolCatalogEntry {
  name: string;
  toolReferenceName: string;
  displayName: string;
  modelDescription: string;
  icon: string;
  annotations: ToolAnnotations;
  inputSchema: z.ZodRawShape;
}

const workspaceParam = () =>
  z.string().optional().describe("Absolute workspace path (optional).");

const limitParam = (description: string) =>
  z.number().int().positive().optional().describe(description);

const docParam = (description: string) =>
  z.string().min(1).describe(description);

const fileParam = () =>
  z.string().min(1).describe("Workspace-relative path of the note to change.");

export const TOOL_CATALOG = [
  {
    name: "flow_search_docs",
    toolReferenceName: "flow-search-docs",
    displayName: `${PRODUCT.commandCategory}: Search Docs`,
    modelDescription:
      "Full-text search over the indexed docs. Returns matching paths with snippets. " +
      "To filter by tag or frontmatter property use flow_list_docs. " +
      FULL_TEXT_SEARCH_TOOL_NOTE,
    icon: "$(search)",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      query: z
        .string()
        .min(1)
        .describe("Text to search for. Supports partial matches."),
      limit: limitParam("Max results to return (default 20)."),
      workspace: workspaceParam(),
    },
  },
  {
    name: "flow_semantic_search",
    toolReferenceName: "flow-semantic-search",
    displayName: "Semantic search",
    modelDescription: SEMANTIC_SEARCH_TOOL_DESCRIPTION,
    icon: "$(sparkle)",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      query: z.string().min(1).describe("Question or concept."),
      limit: z
        .number()
        .int()
        .min(1)
        .max(50)
        .optional()
        .describe("Max results, 1–50 (default 10)."),
      expand: z
        .boolean()
        .optional()
        .describe(
          "Add 1-hop graph neighbours of the top 3 hits (default false).",
        ),
      workspace: workspaceParam(),
      workspaces: z
        .array(z.string())
        .optional()
        .describe("Several workspace roots (default: every open folder)."),
    },
  },
  {
    name: "flow_list_docs",
    toolReferenceName: "flow-list-docs",
    displayName: `${PRODUCT.commandCategory}: List Docs`,
    modelDescription:
      "List docs, optionally only those with a tag and/or a frontmatter property (and a value it contains), with pagination. " +
      "`total` counts every match. Discover tags and property keys with flow_get_vault_overview.",
    icon: "$(list-flat)",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      tag: z.string().optional().describe("Tag, with or without the # prefix."),
      property: z.string().optional().describe("Frontmatter property key."),
      value: z
        .string()
        .optional()
        .describe("Text the property value must contain (case-insensitive)."),
      limit: limitParam("Max results to return."),
      offset: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe("Number of results to skip (for pagination)."),
      workspace: workspaceParam(),
    },
  },
  {
    name: "flow_get_vault_overview",
    toolReferenceName: "flow-vault-overview",
    displayName: `${PRODUCT.commandCategory}: Get Vault Overview`,
    modelDescription:
      "Knowledge base statistics: docs, links, broken links, orphans, tags, properties. " +
      'include: ["tags"] adds every tag with its doc count; ["properties"] adds every frontmatter key with counts and sample values.',
    icon: "$(graph)",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      include: z
        .array(z.enum(["tags", "properties"]))
        .optional()
        .describe('Lists to add: "tags", "properties".'),
      workspace: workspaceParam(),
    },
  },
  {
    name: "flow_get_doc",
    toolReferenceName: "flow-doc",
    displayName: `${PRODUCT.commandCategory}: Get Doc`,
    modelDescription:
      "Everything about one doc: tags (with source), frontmatter properties, link counts, outgoing links " +
      "(line numbers, whether each resolves, #section targets) and backlinks.",
    icon: "$(info)",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      doc: docParam(
        'Doc identifier. Use the vault-relative path (e.g. "folder/readme.md") when the filename is not unique across the workspace. A bare name works only if exactly one doc matches; otherwise the result lists the matching paths to retry with.',
      ),
      workspace: workspaceParam(),
    },
  },
  {
    name: "flow_list_review_comments",
    toolReferenceName: "flow-list-review-comments",
    displayName: `${PRODUCT.commandCategory}: List Review Comments`,
    modelDescription:
      "List the review comments in one document: Obsidian annotations of the form %% Author: comment %% outside frontmatter and code. " +
      "Read-only. Returns { file, total, comments } where each comment has a per-call id (R1, R2, ...), kind (inline|block), 1-based line, author, text, exact raw source and a short context hint. " +
      "Missing docs return found:false. Action contract: to action comments, edit the document so each request is done; delete only a comment whose request is fully addressed by removing its whole %% ... %% annotation and nothing else around it, using the exact raw text; leave unresolved comments in place and report what changed or why each id stays. Never edit code fences or an %% ofk 1 marker.",
    icon: "$(comment)",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      doc: docParam(
        'Doc identifier. Use the vault-relative path (e.g. "folder/readme.md") when the filename is not unique across the workspace. A bare name works only if exactly one doc matches; otherwise the result lists the matching paths to retry with.',
      ),
      workspace: workspaceParam(),
    },
  },
  {
    name: "flow_get_neighbourhood",
    toolReferenceName: "flow-neighbourhood",
    displayName: `${PRODUCT.commandCategory}: Get Neighbourhood`,
    modelDescription:
      "Get the docs around a doc: links in, links out and shared tags, within 1-3 hops, ranked by how they connect.",
    icon: "$(type-hierarchy)",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      doc: docParam(
        'Doc identifier. Use the vault-relative path (e.g. "folder/readme.md") when the filename is not unique.',
      ),
      depth: z
        .number()
        .int()
        .min(1)
        .max(3)
        .optional()
        .describe("Link-hops to traverse (1-3). Default 1."),
      limit: limitParam("Max results to return."),
      workspace: workspaceParam(),
    },
  },
  {
    name: "flow_get_blast_radius",
    toolReferenceName: "flow-blast-radius",
    displayName: `${PRODUCT.commandCategory}: Get Blast Radius`,
    modelDescription:
      "List the docs that would be affected if a doc changed: everything that links to it, up to 3 hops (default 2). " +
      "Call after editing a doc to find what else may need updating.",
    icon: "$(zap)",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      doc: docParam(
        'Doc identifier. Use the vault-relative path (e.g. "folder/readme.md") when the filename is not unique.',
      ),
      depth: z
        .number()
        .int()
        .min(1)
        .max(3)
        .optional()
        .describe("Link-hops to traverse (1-3). Default 2."),
      limit: limitParam("Max results to return."),
      workspace: workspaceParam(),
    },
  },
  {
    name: "flow_find_issues",
    toolReferenceName: "flow-find-issues",
    displayName: `${PRODUCT.commandCategory}: Find Issues`,
    modelDescription:
      'Find problems across the knowledge base. kind="broken_links": links whose target doc, file or heading does not exist. ' +
      'kind="isolated_docs": docs with no links in or out and no tags. ' +
      'kind="diagrams": mermaid code blocks that fail to parse, invalid Excalidraw drawings (drawing blocks, and .excalidraw files the docs link to) ' +
      "and ofk blocks with errors (and .ofk files the docs link to), each with its file, 1-based file line and message. Checks are syntax and layout only.",
    icon: "$(warning)",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      kind: z
        .enum(["broken_links", "isolated_docs", "diagrams"])
        .describe('"broken_links" | "isolated_docs" | "diagrams".'),
      limit: limitParam("Max results to return."),
      include_similarity_hints: z
        .boolean()
        .optional()
        .describe("isolated_docs only: add docs with similar names as hints."),
      workspace: workspaceParam(),
    },
  },
  {
    name: "flow_get_editor_context",
    toolReferenceName: "flow-editor-context",
    displayName: `${PRODUCT.commandCategory}: Get Editor Context`,
    modelDescription:
      `Get what the user is looking at in the ${PRODUCT.shortName} editor: the active doc, the selected text and block, the heading path, ` +
      'the cursor line and the doc\'s 1-hop neighbours. Call this when the user says "this", "here" or "the selection". ' +
      `Returns a clear "no active ${PRODUCT.shortName} editor" result when none is open.`,
    icon: "$(selection)",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      workspace: workspaceParam(),
    },
  },
  {
    name: "flow_validate_markdown",
    toolReferenceName: "flow-validate-markdown",
    displayName: `${PRODUCT.commandCategory}: Validate Markdown`,
    modelDescription:
      `Check Markdown text for syntax mistakes that the ${PRODUCT.name} would render literally or lose ` +
      "(e.g. ==highlight== instead of <mark>, unclosed ::: panels blocks, unknown alert types, " +
      "unclosed HTML comments or code fences, unknown panel icons), mermaid code blocks that fail to parse (code MERMAID) and ofk blocks with errors (code OFK). " +
      "Read-only: reads no workspace files, writes nothing, and needs no indexed workspace. Returns line-numbered issues (1-based line/column) with a suggested fix each, " +
      'or "No issues found."',
    icon: "$(checklist)",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      content: z
        .string()
        .describe(
          "Markdown text to check (pass the full file contents, not a path).",
        ),
    },
  },
  {
    name: "flow_validate_diagram",
    toolReferenceName: "flow-validate-diagram",
    displayName: `${PRODUCT.commandCategory}: Validate Diagram`,
    modelDescription:
      'Check one diagram before you write it. kind="mermaid": the chart source (without the ``` fence); returns the diagram type, ' +
      "or the parse error with its line in the chart. Syntax only: a chart that parses can still fail while drawing (e.g. a gantt task with a bad duration). " +
      'kind="excalidraw": the drawing JSON; reports invalid JSON, a missing elements array, arrows or text bound to missing elements, images without their file. ' +
      'kind="ofk": OpenFlowKit text (without the ``` fence); returns the family, the view titles and every problem with its 1-based line, code and fix hint. Syntax and layout only. ' +
      'kind="d2" or "dot": CLI-rendered diagram source; renders through the registered CLI and returns any stderr diagnostics with line numbers (or a not-installed error). ' +
      "Read-only; needs no indexed workspace and reads no workspace files.",
    icon: "$(pass)",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      kind: z
        .enum(VALIDATE_DIAGRAM_KIND_IDS)
        .describe('"mermaid" | "excalidraw" | "ofk" | "d2" | "dot".'),
      source: z
        .string()
        .describe("The chart source or the drawing JSON, not a file path."),
    },
  },
  {
    name: "flow_get_diagram",
    toolReferenceName: "flow-get-diagram",
    displayName: `${PRODUCT.commandCategory}: Get Diagram`,
    modelDescription:
      'Read an Excalidraw drawing or an OFK diagram: a .excalidraw or .ofk file, or the index-th drawing block (kind="ofk": ofk block) in a Markdown doc. ' +
      'format="summary" (default): drawings give shapes with their labels, connections as from → to with labels, free text and counts; OFK diagrams give views, elements (kind, label) and relations as "A → B (label)". ' +
      'format="svg": the diagram as SVG (a drawing\'s saved preview when there is one). ' +
      'For a CLI format file (.d2, .dot, .gv) or kind="d2"/"dot" block, format="summary" returns its source and format="svg" renders it with the registered CLI. Mermaid charts are not drawings: read their source.',
    icon: "$(symbol-misc)",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      path: z
        .string()
        .min(1)
        .describe("Workspace-relative path of a .excalidraw file or a doc."),
      index: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("For a doc: which drawing block, 1-based (default 1)."),
      format: z
        .enum(["summary", "svg"])
        .optional()
        .describe('"summary" (default) | "svg".'),
      kind: z
        .enum(["drawing", "ofk", ...CLI_DIAGRAM_FORMAT_IDS])
        .optional()
        .describe(
          'For a doc: which blocks "index" counts, "drawing" (default) | "ofk" | "d2" | "dot".',
        ),
      view: z
        .string()
        .optional()
        .describe(
          "OFK only: the view's title (default: the block's view, else the first).",
        ),
      workspace: workspaceParam(),
    },
  },
  {
    name: "flow_search_icons",
    toolReferenceName: "flow-search-icons",
    displayName: `${PRODUCT.commandCategory}: Search Icons`,
    modelDescription:
      `Find icon names to paste instead of guessing. target "markdown" searches the icons ${PRODUCT.shortName} renders in panels and frontmatter (codicons, Phosphor ph, Font Awesome fa6-solid, fa6-regular, fa6-brands) and returns the panel and frontmatter text; target "ofk" searches the icons an ofk diagram resolves (aws, azure, gcp, cncf, tech, tabler) and returns the string for [icon: ...]. ` +
      "Ranked: exact name, prefix, contains, then keywords. " +
      "Read-only; needs no indexed workspace.",
    icon: "$(search)",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      query: z
        .string()
        .describe('A name or word to look for, e.g. "rocket" or "lambda".'),
      target: z
        .enum(["markdown", "ofk"])
        .describe('"markdown" (panels, frontmatter) or "ofk" (ofk diagrams).'),
      set: z
        .string()
        .optional()
        .describe(
          "Only this set: markdown codicon, ph, fa6-solid, fa6-regular, fa6-brands; ofk aws, azure, cncf, gcp, tech, tabler (optional).",
        ),
      limit: z
        .number()
        .int()
        .optional()
        .describe("Maximum results (default 20, max 100)."),
    },
  },
  {
    name: "flow_get_diagram_syntax",
    toolReferenceName: "flow-get-diagram-syntax",
    displayName: `${PRODUCT.commandCategory}: Get Diagram Syntax`,
    modelDescription:
      'The OFK (OpenFlowKit) text reference to read before writing an ofk block or .ofk file: the whole grammar, or with family one family\'s section ("flowchart", "architecture", ...). ' +
      'kind="d2" or "dot" returns a short source example and validation tip for that CLI diagram format. ' +
      `Read-only; needs no indexed workspace. ${PRODUCT.name} shows ofk blocks as diagrams.`,
    icon: "$(book)",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      kind: z
        .enum(["ofk", ...CLI_DIAGRAM_FORMAT_IDS])
        .describe('"ofk" | "d2" | "dot".'),
      family: z
        .string()
        .optional()
        .describe(
          'A family such as "flowchart" or "architecture" (default: all).',
        ),
    },
  },
  {
    name: "flow_fix_broken_link",
    toolReferenceName: "flow-fix-broken-link",
    displayName: `${PRODUCT.commandCategory}: Fix Broken Link`,
    modelDescription:
      "Change a note: rewrite every [[wikilink]] or Markdown link to a missing target so it points at an existing note. " +
      'Writes the file. Find candidates with flow_find_issues (kind "broken_links") and flow_search_docs first.',
    icon: "$(wrench)",
    annotations: DESTRUCTIVE_WRITE_ANNOTATIONS,
    inputSchema: {
      file: fileParam(),
      target: z
        .string()
        .min(1)
        .describe("The broken link target, without brackets."),
      replacement: z
        .string()
        .min(1)
        .describe("The existing note to link to instead, without brackets."),
      workspace: workspaceParam(),
    },
  },
  {
    name: "flow_add_tag",
    toolReferenceName: "flow-add-tag",
    displayName: `${PRODUCT.commandCategory}: Add Tag`,
    modelDescription:
      'Change a note: add a tag to its frontmatter "tags", once. Creates the frontmatter when the note has none. Writes the file.',
    icon: "$(tag)",
    annotations: ADDITIVE_WRITE_ANNOTATIONS,
    inputSchema: {
      file: fileParam(),
      tag: z.string().min(1).describe("The tag, with or without the # prefix."),
      workspace: workspaceParam(),
    },
  },
  {
    name: "flow_set_property",
    toolReferenceName: "flow-set-property",
    displayName: `${PRODUCT.commandCategory}: Set Property`,
    modelDescription:
      "Change a note: set one frontmatter property, replacing its value. Creates the frontmatter when the note has none. Writes the file.",
    icon: "$(symbol-property)",
    annotations: DESTRUCTIVE_WRITE_ANNOTATIONS,
    inputSchema: {
      file: fileParam(),
      key: z.string().min(1).describe("The property name."),
      value: z.string().describe("The new value."),
      workspace: workspaceParam(),
    },
  },
  {
    name: "flow_create_note_from_template",
    toolReferenceName: "flow-create-note",
    displayName: `${PRODUCT.commandCategory}: Create Note From Template`,
    modelDescription:
      "Create a new note, optionally from a template note in which {{title}} is filled in. " +
      "Never overwrites an existing note. Writes the file.",
    icon: "$(new-file)",
    annotations: CREATE_ANNOTATIONS,
    inputSchema: {
      path: z
        .string()
        .min(1)
        .describe(
          "Workspace-relative path of the new note (.md is added when missing).",
        ),
      title: z
        .string()
        .optional()
        .describe(
          "Title for {{title}} in the template. Defaults to the file name.",
        ),
      template: z
        .string()
        .optional()
        .describe("Workspace-relative path of a template note (optional)."),
      workspace: workspaceParam(),
    },
  },
] as const satisfies readonly ToolCatalogEntry[];

export type ToolName = (typeof TOOL_CATALOG)[number]["name"];

type CatalogEntry = (typeof TOOL_CATALOG)[number];
type EntryFor<N extends ToolName> = Extract<CatalogEntry, { name: N }>;

/** The validated input type of one catalog tool. */
export type ToolInput<N extends ToolName> = z.infer<
  z.ZodObject<EntryFor<N>["inputSchema"]>
>;
