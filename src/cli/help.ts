/** Overall and per-command help text for the headless CLI. */

export const HELP = `flow <command> [args] [flags]

Index:
  index [--force]                    build/refresh the headless index

Read (always print JSON):
  overview [--tags] [--include tags,properties]
                                     vault stats
  list [--tag x] [--property k] [--value v] [--limit n] [--offset n]
  search <query> | --query q [--limit n] [--offset n]
  doc <note>                         metadata, body, links and backlinks
  comments <note> [--limit n] [--offset n]
                                     review comments (%% Author: comment %%)
  neighbourhood <note> [--depth 1-3] [--limit n] [--offset n]
  neighbors ...                      alias of neighbourhood
  blast <note> [--depth 1-3] [--limit n] [--offset n]
  issues <broken_links|isolated_docs> [--kind k] [--limit n] [--offset n] [--hints]
  orphans [--limit n] [--offset n] [--hints]
  unlinked [--limit n] [--offset n]
  suggest <note> [--limit n] [--offset n]

Write (support --dry-run; edit files, then refresh the cache):
  fix-link <file> <target> <replacement>
  add-tag <file> <tag>
  set-property <file> <key> <value>
  new-note <path> [--title t] [--template path] [--type t] [--content t | --from-file f | --stdin]
  update-note <note> (--content t | --from-file f | --stdin) [--expected-mtime ms]
  append-note <note> (--content t | --from-file f | --stdin) [--expected-mtime ms]
  link <source-note> <target-note> [--alias a] [--heading h]

Agent:
  mcp [--workspace <path>] [--help]  run the stdio MCP server for external agents

Help:
  help [command]                     show help, or one command's help
  help --help                        show this help command's help

Global flags (all commands except mcp):
  --workspace <path>                 vault root (default FLOW_WORKSPACE_PATH or cwd)
  --json                             JSON for index, writes, help, version and errors; reads always print JSON
  --flag=value                       pass values that start with -- (e.g. --content=-- dash)
  --                                 treat the rest of the arguments as positionals
  --help, -h                         show help for the command
  --version, -V                      print CLI version and build identity

Examples:
  flow doc onboarding --workspace .
  flow new-note ideas/plan.md --title "Plan" --type Project
  flow update-note onboarding --from-file draft.md --expected-mtime 1760000000000
  flow --version

Run flow help <command> for options, defaults and usage.
The CLI cache is separate from the editor's (Flow home cli-storage/).`;

export const COMMAND_HELP: Record<string, string> = {
  index: `flow index [--force] [--workspace <path>] [--json]

Build or refresh the CLI's index cache. Every command checks freshness first.
--force rebuilds the index from scratch. --dry-run is not supported.`,
  overview: `flow overview [--tags] [--include tags,properties] [--workspace <path>] [--json]

Print vault statistics: documents, links, tags, properties, orphans, broken
links, link density and timestamp. --tags adds tagList and propertyList;
--include takes a comma-separated list of tags and/or properties.
Read commands always print JSON.`,
  list: `flow list [--tag x] [--property k] [--value v] [--limit n] [--offset n]

List documents, optionally filtered by tag and/or frontmatter property and
value. Filters are ANDed and case-insensitive; --value requires --property.
Limit defaults to 50, offset to 0. total counts every match before paging; rows
include value when filtering by property.`,
  search: `flow search <query> | --query <query> [--limit n] [--offset n]

Search indexed body text. The CLI cache always stores note bodies, so search
works without changing .vscode/settings.json. --query is the flag form of the
positional query. Limit defaults to 20, offset to 0; total counts every match
before paging.`,
  doc: `flow doc <note>

Show one note's metadata, tags (with source), properties, raw content and
mtimeMs, outgoing links and backlinks, with line numbers and context. Accepts a
vault-relative path, basename (with or without extension) or title,
case-insensitively. Missing and ambiguous notes print found:false (with
matches) and exit 1; pass the full vault-relative path when ambiguous.`,
  comments: `flow comments <note> [--limit n] [--offset n]

List the review comments (Obsidian %% Author: comment %% annotations) in one
note as JSON: { file, total, comments }, each with id (R1 upward), kind
(inline or block), 1-based line, author, text, exact raw source and a short
context hint. Accepts a vault-relative path, basename or title like flow doc.
Missing and ambiguous notes print found:false and exit 1. Limit defaults to
50, offset to 0; total counts every comment before paging.`,
  neighbourhood: `flow neighbourhood <note> [--depth 1-3] [--limit n] [--offset n]

Show notes around a note through outgoing links, backlinks and shared tags,
ranked with score and linkType (outgoing, backlink, tag). Depth defaults to 1
(max 3); limit defaults to 50, offset to 0; total counts every match before
paging. Self-links are not returned.`,
  blast: `flow blast <note> [--depth 1-3] [--limit n] [--offset n]

Reverse reachability: notes whose links reach this note, by depth. Depth
defaults to 2 (max 3); limit defaults to 50, offset to 0; total counts every
match before paging. A note that links to itself appears in its own results.`,
  issues: `flow issues [kind] | --kind <kind> [--limit n] [--offset n] [--hints]

List problems. kind is broken_links (the default) or isolated_docs; diagram
issues are not available in the CLI yet. --kind is the flag form of the
positional kind. Limit defaults to 200, offset to 0; total counts every match
before paging. --hints only affects isolated_docs and adds similarityHints
based on matching titles or paths.`,
  orphans: `flow orphans [--limit n] [--offset n] [--hints]

Alias of issues isolated_docs: notes with no links in or out and no tags.
Limit defaults to 200, offset to 0; total counts every match before paging.
--hints adds similarityHints based on matching titles or paths.`,
  unlinked: `flow unlinked [--limit n] [--offset n]

List notes with no links in or out, regardless of tags (Obsidian-style
unlinked notes). Results include tags. Limit defaults to 200, offset to 0;
total counts every match before paging.`,
  suggest: `flow suggest <note> [--limit n] [--offset n]

Rank link candidates by shared tags, title/stem words and common link
neighbours, with score and reasons. Already-linked notes are excluded; body
text is not searched. Limit defaults to 5, offset to 0; total counts every
candidate before paging.`,
  "fix-link": `flow fix-link <file> <target> <replacement> [--dry-run] [--json]

Replace every occurrence of the exact indexed link target in one note,
preserving aliases, headings, embeds and Markdown link paths. The replacement
must match an existing note or file in the workspace and must not contain
wikilink syntax or line breaks. --dry-run previews without writing files.`,
  "add-tag": `flow add-tag <file> <tag> [--dry-run] [--json]

Add a frontmatter tag, creating frontmatter when missing; a leading # is
stripped and tags cannot contain spaces. Duplicate checking is case-insensitive
across frontmatter and inline #tags; an existing block tags: list is rewritten
in flow style. --dry-run previews without writing files.`,
  "set-property": `flow set-property <file> <key> <value> [--dry-run] [--json]

Create or update a frontmatter property. Values are written safely as YAML
strings (ambiguous scalars are quoted and quotes are preserved); surrounding
whitespace is trimmed. --dry-run previews without writing files.`,
  "new-note": `flow new-note <path> [--title t] [--template path] [--type t] [--content t | --from-file f | --stdin] [--dry-run] [--json]

Create a new Markdown note. .md is appended unless the path ends in .md or
.markdown; missing folders are created; an existing note is never overwritten.
--template copies a Markdown template (workspace-relative path or note
basename) and substitutes only {{title}}, using --title or the filename stem;
it cannot be combined with content flags. --content/--from-file/--stdin write
the supplied content instead (one of the three; --from-file is resolved
relative to the workspace). --type writes default frontmatter and an H1 when no
content is supplied. --dry-run previews without writing files.`,
  "update-note": `flow update-note <note> (--content t | --from-file f | --stdin) [--expected-mtime ms] [--dry-run] [--json]

Replace a note's full content. <note> resolves like flow doc (path, basename
or title). Content comes from exactly one of --content, --from-file (resolved
relative to the workspace) or --stdin. --expected-mtime refuses to write when
the note's mtimeMs (from flow doc) changed. Writes atomically (temp file +
rename) and refreshes the cache; --dry-run previews without writing.`,
  "append-note": `flow append-note <note> (--content t | --from-file f | --stdin) [--expected-mtime ms] [--dry-run] [--json]

Append markdown verbatim to the end of an existing note. Content comes from
exactly one of --content, --from-file (resolved relative to the workspace) or
--stdin. --expected-mtime guards against concurrent edits. Writes atomically
(temp file + rename) and refreshes the cache; --dry-run previews without
writing.`,
  mcp: `flow mcp [--workspace <path>] [--help]

Run a stdio MCP server (JSON-RPC 2.0 over newline-delimited stdin/stdout) with
Tolaria-compatible primary tools (search_notes, get_vault_context, list_vaults,
attach_vault, get_note, create_note, update_note, append_to_note) plus Flow's
graph and linking tools. --workspace sets the initial vault (defaults to
FLOW_WORKSPACE_PATH or the working directory); every tool also accepts an
optional active vaultPath (or workspace alias). --help (-h) prints this help.
Unknown arguments are rejected. Register it from VS Code with
"Flow: Connect agents (MCP)".`,
  link: `flow link <source-note> <target-note> [--alias a] [--heading h] [--dry-run] [--json]

Add a wikilink under ## Related (creating the heading when missing). Idempotent
for the same resolved target. The target must be an indexed note; use a unique
basename or vault-relative path. Alias must not contain "|", "[", "]" or line
breaks; heading must not contain "#", "|", "[", "]" or line breaks. --dry-run
previews without writing files and still reports changed:true when it would add
the link.`,
  help: `flow help [command] [--json]

Show the overall command list, or options, defaults and usage for one command.
flow help --help shows this help command. With --json the output is
{"help":"..."}.`,
};

const GLOBAL_FLAGS_FOOTER =
  "Global flags: --workspace <path>, --json, --help (-h), --version (-V); --flag=value passes values that start with --.";

export function commandHelp(topic: string): string | undefined {
  const key = topic === "neighbors" ? "neighbourhood" : topic;
  const text = COMMAND_HELP[key];
  if (!text || key === "mcp") return text;
  return `${text}\n\n${GLOBAL_FLAGS_FOOTER}`;
}
