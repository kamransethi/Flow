# Flow Roadmap

_Direction, not a commitment. Updated 2026-12-30._

> **Launch is HELD.** Nothing is published, re-tagged or replaced until Kamran hand-tests the exact release candidate and gives explicit approval for an exact version. Sources: [RC hand-test checklist](harness/docs/WORKFLOW.md#rc-hand-test-checklist), [spec 239 decision packet](specs/239-changelog-vsix-audit/decision-packet.md).

## What Flow is

Flow is a WYSIWYG Markdown editor for Visual Studio Code: visual writing with clean Markdown source, diagrams-as-code, Office/PDF/spreadsheet viewers, a local knowledge graph over your workspace, and one set of agent tools across the CLI, MCP and VS Code Language Model tools. See [README](README.md), [CHANGELOG](CHANGELOG.md) and the [docs site](https://kamransethi.github.io/Flow/).

## Now — launch gate (held)

- **Hand-test required.** The prepared RC hand-test evidence for the Left Panel is **NOT RUN** ([spec 246 evidence](specs/246-left-panel-one-panel/evidence/rc-hand-test.md)); run the [checklist](harness/docs/WORKFLOW.md#rc-hand-test-checklist) against the exact RC VSIX in a clean profile before any publish decision.
- **Published release line: v2026.12.2701** (2026-12-27; Marketplace, Open VSX, GitHub Release and docs site), with `package.json` at `2026.12.2701` ([spec 227](specs/227-tier1-listing-fix/publish-readiness.md), [CHANGELOG](CHANGELOG.md)).
- **Next build, not published.** Candidate **v2026.12.2801** was built from `develop` with the fixed packaged changelog; the A/B/C decision is pending and nothing was published ([spec 239 decision packet](specs/239-changelog-vsix-audit/decision-packet.md)). The packet notes an R1 launch-gate target of 2026-01-09; that is not an approval or a commitment.
- **Waiting in `[Unreleased]`:** Flow Sheets, the Flow Home cockpit, one canonical tool registry, `flow doctor`, page view, review comments, OFK/Mermaid fixes, lazy-loading P0 and the default-off Share/skills flags ([CHANGELOG](CHANGELOG.md)).

## Next — release train and queued work

- **Release train.** Once the launch gate clears, cut the next calendar-version release from `develop` through `npm run release`: gate, dated changelog section, Marketplace + Open VSX + GitHub Release and docs deploy ([WORKFLOW § Releasing](harness/docs/WORKFLOW.md#releasing), [ADR 0033](docs/adr/0033-release-push-and-marketplaces.md)).
- **Spec 232 — MCP tool annotations.** T001–T008 shipped in `[Unreleased]`; T009 (post-release directory-listing follow-up) waits for a release and separate owner approval ([spec 232](specs/232-mcp-tool-hints/spec.md)).
- **Spec 235 — performance and lazy loading.** Phase 1 P0 shipped; Phase 2 P1 (host side bundles, deferred indexing, lazy webview features, 6 MB eager-JS gate; T013–T015, T017–T018) and Phase 3 P2 (VSIX prune, Graphviz WASM, D2 engine decision; T019–T022) remain open ([spec 235](specs/235-performance-lazy-loading/spec.md), [tasks](specs/235-performance-lazy-loading/tasks.md)).
- **Spec 233 — Vega-Lite charts.** Spike complete; implementation waits for owner plan approval on D1–D4 ([spec 233](specs/233-vega-lite/spec.md)).
- **Spec 268 — default-off flags.** Share in Flow Home and the skills marketplace stay hidden behind off-by-default `flow.home.share.enabled` and `flow.skills.marketplace.enabled`; enabling either is an owner hand-test decision ([spec 268](specs/268-feature-flags-share-skills/spec.md)).
- **Harness follow-ups in `STATE.md`:** spec 202 Phase 6 verification, spec 199 audit follow-ups and the UX assessment for open visual-uplift rows ([STATE](harness/state/STATE.md)).

## Documentation debt — explain-itself track

FlowIntel answers only as well as the repository explains itself. A question it cannot answer from the index is a documentation task, not a retrieval fix; these gaps came from the 2026-12-30 owner-call questions (11 questions, 10/11 top-3):

- **Fonts (documented 2026-12-31).** The available fonts and how to change them are now listed in [Fonts and page layout](docs/site/05.knowledge/01.knowledge-and-views.md#fonts-and-page-layout) and the [settings reference](docs/site/07.reference/01.settings-and-privacy.md); defaults are Inter (headings, body and UI) and IBM Plex Mono (code), set with `flow.fontHeading`, `flow.fontBody` and `flow.fontCode` ([ADR 0004](docs/adr/0004-design-system-and-themes.md), [DESIGN § 3 Typography](harness/docs/DESIGN.md#3-typography)).
- **Themes (documented 2026-12-31).** [Themes](docs/site/05.knowledge/01.knowledge-and-views.md#themes) lists the ten curated presets and the three modes (Daylight, Evening and Night); preset names live in [flowThemePresets.ts](src/shared/flowThemePresets.ts) ([spec 001](specs/001-themes/spec.md), [spec 208](specs/208-evening-mode/spec.md), [ADR 0036](docs/adr/0036-theme-modes.md)).
- **Capability registry completeness.** Add missing FlowIntel capability-registry entries, starting with DOCX/Word export, which [Git, import and export](docs/site/06.integrations/01.git-and-export.md#export) and [ADR 0014](docs/adr/0014-viewers-and-export-pipelines.md) document but no surfacing registry entry covers.
- **The rule.** When FlowIntel cannot answer a question, write the doc or registry entry, index it, and add the question to the FlowIntel golden gate; update this track as each gap closes ([spec 270](specs/270-roadmap-documentation-debt/spec.md)).

## Later — evidenced directions

- **Diagram parity and charts.** Vega-Lite is the next chart format, with listed Phase 2 items (Sheets-preset chart, frontmatter/table/XLSX data, data-table toggle, remote-data opt-in, Vega full grammar, worker compile) ([spec 233](specs/233-vega-lite/spec.md)); Graphviz WASM and a recorded D2 engine decision are Phase 3 of spec 235 ([spec 235](specs/235-performance-lazy-loading/tasks.md)). Formats stay registry-driven ([ADR 0021](docs/adr/0021-registry-driven-diagram-formats.md)).
- **Reusable components as separate products (owner direction).** Evaluate extracting reusable Flow components as their own products. FlowIntel, the local knowledge-index engine, is already maintained in its own repository ([github.com/kamransethi/flowintel](https://github.com/kamransethi/flowintel)); publishing packages is an owner decision and is not approved.
- **Sharing beyond opt-in.** Share v0, restore/undo and recovery are built behind the default-off flag ([spec 237](specs/237-flow-home-share-v0/spec.md), [spec 244](specs/244-wordlike-restore-recovery/spec.md), [spec 268](specs/268-feature-flags-share-skills/spec.md)); enabling them ships only after hand-test and owner approval.
- **Spec 165 — semantic search not-found verdict.** Built-in semantic search has no similarity threshold or not-found verdict: `topK` sorts dot products and vector-plus-FTS fusion returns a reciprocal-rank score, discarding absolute cosine similarity, so an absent-topic query still returns nearest neighbours. Add a calibrated verdict returning the best cosine plus `found`/`weak`/`not_found`, mirroring FlowIntel's verdict design once proven ([semantic.ts](src/core/graph/queries/semantic.ts)).

## Principles and non-goals

- **Git-native, not a Git replacement.** Notes are plain Markdown in your repository; untouched blocks save as written so Git diffs stay focused ([ADR 0005](docs/adr/0005-document-model-and-save-fidelity.md)). Flow reuses existing Git sync/history/diff and adds no drafts/branches UI, pull requests, publishing, rendered diff editor or new Git menu ([spec 237](specs/237-flow-home-share-v0/spec.md), [spec 244](specs/244-wordlike-restore-recovery/spec.md)).
- **Agents see the same outputs.** One canonical registry drives the CLI, MCP server, LM tools and generated docs listing ([spec 247](specs/247-canonical-tool-registry/spec.md), [ADR 0016](docs/adr/0016-host-agent-mcp-and-ai.md), [ADR 0037](docs/adr/0037-cli-path-and-mcp.md)). New AI work hands the host agent context and tools instead of adding a second chat or agent loop ([ABSTRACTIONS](harness/docs/ABSTRACTIONS.md)).
- **Keep the common path fast; lazy-load minority features.** Mermaid loads on demand, hidden Markdown webviews are not retained and eager JS is budget-gated ([ADR 0040](docs/adr/0040-lazy-loading-and-retained-state.md)); cost is dominated by eager code and retained webviews, not minority diagram formats ([spec 235](specs/235-performance-lazy-loading/spec.md)).
- **Default-off for unfinished or optional surfaces.** Share and the skills marketplace sit behind off-by-default flags ([spec 268](specs/268-feature-flags-share-skills/spec.md)); built-in AI stays off until the user chooses a connection ([ADR 0016](docs/adr/0016-host-agent-mcp-and-ai.md)).

## How this roadmap is maintained

This file is a short index of evidence, not a spec. `CHANGELOG.md` is the shipped record; `specs/<NNN>-<name>/` holds the detail; `docs/adr/` holds settled decisions; `harness/docs/` and `harness/state/` hold process and live state. Update the roadmap when a feature finishes or an owner decision changes what is queued, linking each item to its spec, doc, ADR or changelog entry. No item moves forward without that evidence ([feature lifecycle](harness/HARNESS.md)).
