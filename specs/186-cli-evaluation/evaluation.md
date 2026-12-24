# Flow CLI evaluation — `samples/feature-tour`

Date: 2026-12-20
CLI: `node dist/cli/flow.cjs` (development build of `048d90e` + headless CLI merge)
Vault: `samples/feature-tour` (23 files)

## Method

- Indexed and queried the real sample vault read-only with a private cache (`FLOW_CLI_STORAGE_ROOT_OVERRIDE`). The tracked sample was not modified.
- Four isolated subagents tested separate copies of the sample, each with its own cache. They were told to learn the CLI only from `flow help`; they did not read repository source, tests, docs or ADRs, and could not edit the repository.
- Subagent scopes:
  1. Read basics: `help`, `index`, `overview`, `list`, `search`, `doc`.
  2. Graph reads: `neighbourhood`, `blast`, `issues`, `orphans`, `unlinked`, `suggest`.
  3. Writes: `fix-link`, `add-tag`, `set-property`, `new-note`, `link`, dry-run, cache refresh.
  4. Global UX: workspace resolution, settings, cache freshness, output/exit codes, validation, end-to-end workflow.

## Direct run on `samples/feature-tour`

```text
index     8 documents, 2 links, 0 broken links, 7 orphans
overview  8 docs, 9 tags (4 are CSS hex colours), 7 properties, link density 0.25
list      README.md, STRESS_TEST_DOC.md, STRESS_TEST_DOC-sheet.csv, deck.html,
          sample.bpmn, sample.drawio.svg, sample.ofk, sample.xlsx
search    Flow -> 0 results + "Full-text search is off" note (default setting)
suggest   STRESS_TEST_DOC -> README.md (title words), CSV sidecar (title words)
neighborhood/neighbourhood STRESS_TEST_DOC -> []
blast     STRESS_TEST_DOC -> itself at depth 1 (self-links in the note)
orphans   7; unlinked 7 (dominated by indexed non-Markdown files)
```

Surprises on the real sample:

- `linked-note.markdown` — the sample's main wikilink/tag/backlink note — is **not indexed** because `.markdown` is not in the default `flow.indexer.indexedFileTypes`. The sample's `page.htm` is excluded for the same reason (`.html` is a default type, `.htm` is not).
- Only two links exist in the index, both self-links inside `STRESS_TEST_DOC.md` (`[[STRESS_TEST_DOC]]` and its embed). `README.md` has no parsed links.
- Inline `<span style="color: #2e7d32">` spans are parsed as hashtags, producing fake tags `2e7d32`, `c62828`, `ef6c00`, `1565c0`. This is the shared engine/parser, not a CLI-only bug.
- Indexed non-Markdown files (`deck.html`, `sample.bpmn`, `sample.drawio.svg`, `sample.ofk`, `sample.xlsx`, `STRESS_TEST_DOC-sheet.csv`) count as documents and dominate the orphan/unlinked lists.
- Suggestion quality is weak on this sparse sample: shared generic title stems (`sample`) rank `sample.*` files, while body text is ignored. `--hints` on orphan lists is similarly just title/path matching.

## Feature test matrix

| Area | Feature | Result | Notable findings |
| --- | --- | --- | --- |
| Read | `help` / `--help` | PASS | Prints full help, exit 0; `help --json` returns `{help}`. No per-command help, examples, exit codes or settings-file details. |
| Read | `index` | PASS | Builds/refreshes index, summary text or JSON with `--json`; `--force` rebuilds. `--dry-run` is ignored and still refreshes the cache. |
| Read | `overview` | PASS | Always JSON; `--tags` adds `tagList` and `propertyList`. Tag counts polluted by hex colours. |
| Read | `list` | PASS | Tag/property/value filters (ANDed, case-insensitive), `--limit`/`--offset`, `total` before paging; value filter requires property. Invalid/missing flag values silently fall back; unknown flags ignored. |
| Read | `search` | PASS with setup | Requires workspace `.vscode/settings.json` `flow.indexer.fullTextSearch: true` and reindex. When off: exit 0, `total:0`, explanatory `note`. Matches body text (not frontmatter); case-insensitive substring/OR-like behavior; snippets returned. Default limit 20. |
| Read | `doc` | PASS | Path/basename/title resolution case-insensitive; missing note exit 0 `found:false`; duplicate basenames return `ambiguous:true`, `matches`, helpful message (still exit 0). Metadata, tags with source, properties, counts, outgoing/backlinks with line and context work. |
| Graph | `neighbourhood` | PASS | Undirected outgoing + backlinks + shared-tag neighbours; default depth 1, accepted 1-3, default limit 50; returns depth/score/linkType. Excludes self. Missing/ambiguous exit 0 `found:false` (ambiguous includes matches). |
| Graph | `blast` | PASS | Reverse reachability; default depth 2, limit 50; accepts depth 3 even though help says 1-2. `total` is truncated under `--limit`. Self-link makes a note appear in its own blast. |
| Graph | `issues broken_links` | PASS | Detects broken wikilinks/embeds and relative Markdown links with source, line, context, reason and link type. `--hints` has no effect here. Missing kind defaults to `broken_links`. |
| Graph | `issues isolated_docs` | PASS | Flow orphans = no links in/out and no tags; `--hints` adds title/path `similarityHints`. Exact kind names required (`broken_links`, `isolated_docs`). |
| Graph | `orphans` | PASS | Same as `issues isolated_docs` and always includes `similarityHints` (even without `--hints`); `total` truncated by `--limit`. |
| Graph | `unlinked` | PASS | No links in/out regardless of tags; rows include `tags`; `total` is full count even with `--limit` (inconsistent with orphans/issues/blast). |
| Graph | `suggest` | PASS with limits | Shared tags + shared title/stem words + common neighbours, scored with reasons; default limit 5. Does not exclude already-linked notes; ignores body text; ambiguous names return `found:false` without ambiguity details. |
| Write | `fix-link` | PASS | Replaces all occurrences of exact indexed target in one file, preserving alias/heading/embed/Markdown path; dry-run and cache refresh work. Replacement target is not validated; same target/replacement is a no-op success. |
| Write | `add-tag` | PASS | Creates frontmatter when absent; strips leading `#`; rejects spaces; rewrites block `tags:` to flow style `[a, b]`; duplicate frontmatter tag is a no-op (case-sensitive); inline tags are not detected. |
| Write | `set-property` | PASS with limits | Adds/updates key, creates frontmatter, preserves unrelated keys/CRLF/block lists; dry-run preview. Values are effectively strings (numbers/booleans read back as strings); double quotes are stripped from values. |
| Write | `new-note` | PASS | Appends `.md` unless `.md`/`.markdown`; creates folders; refuses existing path (also in dry-run); `--template` copies Markdown and replaces only `{{title}}`; path escapes refused. |
| Write | `link` | PASS with limits | Adds `[[target#heading|alias]]` under `## Related` (creates section), idempotent by resolved path, dry-run preview, cache refresh; rejects non-indexed targets; allows self-links; alias/heading are unescaped. Basename collision falls back to note title. |
| Global | Workspace resolution | PASS | `--workspace` anywhere (absolute/relative), else `FLOW_WORKSPACE_PATH`, else cwd; missing workspace exits 1. Bare cwd indexes arbitrary directories recursively (no vault marker). |
| Global | Output/exit codes | PASS with contract issues | Read commands always pretty JSON (`--json` no-op for reads); `index`/writes human summary by default, JSON with `--json`; errors go to stderr, exit 1, JSON error with `--json`; missing notes exit 0 `found:false`. |
| Global | Flags/validation | PARTIAL | `--workspace` and `--json` work in any position; boolean flags before positionals can consume the next argument (e.g. `add-tag --dry-run file tag` fails). Unknown flags and invalid/non-positive numbers are silently ignored. |
| Global | Settings | PASS | Reads workspace `.vscode/settings.json` best-effort; malformed JSON ignored; `flow.indexer.fullTextSearch` enables search; hidden folders/`.flow`/`node_modules` excluded. `.gitignore` not applied. |
| Global | Cache | PASS | Cache outside vault under Flow home `cli-storage/`; separate from editor; override env works; same-basename workspaces disambiguated by hash; concurrent `overview` runs returned valid JSON. Cache refreshes on reads (not only when explicitly asked). |
| Global | Path safety | PASS | `new-note` escapes (`..`, absolute, leading slash) refused; existing notes not overwritten; missing args/unknown commands exit 1; error messages clear. |
| Global | Performance | PASS (sample) | Release/dev CLI startup + cached read ~75 ms; `index --force` ~230-260 ms on 8-doc sample. Large-vault behavior not tested here (writes still rewrite cache per ADR 0023). |

## Usefulness verdict

**Good fit today:** headless shell agents and scripts that need fast, structured read access to the Flow vault graph (overview, filtered lists, document metadata/backlinks, broken links, orphans vs unlinked notes) and conservative, reviewable note edits (`link` with idempotence and heading/alias, `add-tag`, `set-property`, `new-note` with template, `fix-link`), without VS Code open. Separate CLI cache, workspace-relative path guards, dry-run, clear stderr errors and JSON payloads make it safe to automate.

**Weak / risky today:**

1. **Sample/default mismatch:** `.markdown` (and `.htm`) are omitted by default, so the sample's `linked-note.markdown` is invisible to every CLI command until settings are changed. An external agent trying the sample gets a misleading graph (2 self-links, 7 orphans). Either add `.markdown`/`.htm` to defaults or make the sample's settings explicit; document the setting (now documented).
2. **Silent input handling:** unknown flags, invalid/non-positive numbers, missing flag values and boolean flags before positionals silently fall back or misparse. For agents, failing loudly on unknown/invalid flags is more useful than defaults. Documented the flag-placement and fallback behavior; should be fixed in the parser/validation layer.
3. **Exit-code semantics:** missing/ambiguous notes and search-off return exit 0. Agents must inspect `found`, `ambiguous`, `total` and `note`. `doc`/`neighbourhood`/`blast` at least include explicit flags; `suggest` loses ambiguity info.
4. **Inconsistent totals/paging:** `issues`, `orphans`, `blast` and `search` report limited count as `total`, while `list` and `unlinked` report full matches. Only `list` supports offset. This can hide more work from an agent scanning results.
5. **Read/write output convention:** read commands always JSON, writes/`index` text by default. It works but is inconsistent; `--json` being a no-op for reads surprised testers. Docs now state the exact contract.
6. **Tag parser false positives:** CSS hex colours become tags and pollute tag filters/stats in both CLI and editor; this contradicts the Markdown/agent docs saying hex colours are not tags. Shared parser fix needed.
7. **Orphan/suggestion noise:** non-Markdown indexed files dominate orphan/unlinked lists; `--hints` is title/path-only and often suggests `sample.*` siblings; `suggest` includes already-linked notes and ignores body text. Useful as hints only, not findings.
8. **Write fidelity edges:** `set-property` is string-only and strips double quotes; `add-tag` duplicate check is case-sensitive and frontmatter-only; `link` alias/heading are unescaped and self-links allowed; `fix-link` does not validate the replacement; `--dry-run` can still refresh the cache (`index --dry-run` always does). Documentation warns about these.
9. **Cache refresh on every read:** `index` is effectively optional and every read may rewrite cache; fine on the 8-doc sample (~75 ms), but large-vault read throughput may suffer. `index --dry-run` still writes cache.
10. **Discoverability:** help has no per-command sections, defaults, settings keys, exit-code rules or examples. The new docs page covers this for users; enrich `flow help` later.

## Recommended follow-ups (not done in this docs-only change)

1. Add `.markdown` (and decide `.htm`) to default indexed file types, or set explicit indexed types in the sample vault; add a test for sample-vault indexing.
2. Stop matching hex colours as hashtags (`src/core/graph/hashtags.ts`) and add regression tests.
3. Validate CLI flags/values: reject unknown flags, require values, parse booleans before positionals, fail invalid depths/limits; make `--json` consistently control format or document read JSON as fixed.
4. Make `total` consistently full-match (or add `total` + `returned`) and add `--offset` where useful; remove `diagrams` from the error list or implement it; make `--hints` behavior consistent.
5. Make `suggest` exclude existing links (or flag them) and include ambiguity details; optionally add body-text signals.
6. Fix write edge cases: typed/escaped property values, case-insensitive/ frontmatter+inline duplicate handling, validate `fix-link` replacement, escape/reject alias/heading wikilink syntax, clean `## Related` insertion spacing, and report dry-run `changed` accurately.
7. Consider a not-a-vault guard before recursively indexing cwd, and refresh cache from one command rather than rewriting on every read.
8. Add per-command help and maybe a small machine-readable schema/version field.

## Docs added

- New VitePress page: `docs/site/04.ai/02.agent-tools-and-cli.md` (rewritten to `/docs/integrations/cli`), linked in the sidebar and from the Language Model tools page.
- `README.md`: short Headless CLI section with build command and link to the guide.
- `CHANGELOG.md`: `[Unreleased]` entry.
- `.vitepress/theme/DocsHome.vue`: category description mentions the headless CLI.
- Verified `npm run docs:build` succeeds.
