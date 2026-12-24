# Flow CLI spike notes

> Spike scripts and fixture vaults were local scratch and are not retained; the commands below are historical.

Prototype of a headless vault CLI for external agents (Claude Code, OpenCode, any shell agent).
Reuses `src/core/graph` queries/write tools and the extension's `GraphDatabase` + indexer through a
build-time `vscode` shim (spike-local vscode-stub). No tracked files were changed.

## Run

```sh
node spike/build.mjs
node spike/run.mjs help
node spike/run.mjs issues broken_links --workspace spike/work-vault --json
node spike/feedback-loop.mjs
```

`run.mjs` isolates graph.json/search.json under `spike/storage` with
`FLOW_STORAGE_ROOT_OVERRIDE` and enables full-text bodies (`FLOW_SPIKE_FULLTEXT=1`).

## Validated

`feedback-loop.mjs`: 23 checks pass on a fixture vault (8 notes), ~3.1s total (~137ms/command).
Covered: broken links, code-fence false positives, Flow orphans vs unlinked, suggestions, full-text
search, dry-run, link insert/duplicate/backlink, fixing all broken links, frontmatter tools, new-note
overwrite refusal, path escape refusal, external edit freshness, deletion pruning.

## Benchmarks (1,000 synthetic notes, 4,000 links, 2.3 MB graph.json)

| Step | Time |
| --- | --- |
| Cold `index --force` | ~2.1-2.7s |
| Warm read (`overview`/`suggest`/`issues`) with mtime fast path | ~150-160ms |
| Warm read before fast path (always sql.js reindex+save) | ~1.5-1.6s |
| Actual write (`link` on 1k notes, full reindex) | ~2.4s |
| Node CLI startup (`help --json`) | ~110ms |
| Bundle size | ~436 KB + sql-wasm.wasm |

## Findings

- Existing write tools require `.md` in `file`; CLI needs note-name resolution (added in the spike CLI).
- Flow `orphans` = no links AND no tags; tagged notes with zero links are invisible there. Added
  `unlinked` (no incoming or outgoing links).
- Metadata-only `suggest` works for tagged notes (onboarding -> team/handbook.md) and returns
  nothing for untagged notes (`scratch.md`); needs body/semantic fallback in production.
- Existing write tools have no dry-run; only `link` implements `--dry-run`.
- Fast path matters: reading/writing graph.json+search.json per command costs ~1.5s at 1k notes;
  simple mtime check drops reads to ~150ms (production should use hashes/indexedAt, not mtimes).
- Indexer/database/config/logger import `vscode`; the spike needed an esbuild alias shim. Production
  should extract a vscode-free indexing/config/log seam instead.
- A docs-site copy (`docs/site`, 21 notes) reports 56 broken links because `/docs/...` are web routes,
  not vault paths; CLI must honour ignore/config settings.
- Alias+heading ordering bug fixed in the spike: `[[target#heading|alias]]`.
