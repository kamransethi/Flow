# Architecture Decision Records

An ADR records one decision an agent or contributor must follow, and why. Read the `Rule` and `Enforcement` sections first. The rest explains the reasoning.

**One folder.** Every ADR lives here: app decisions and agent-harness decisions (agent docs, guardrail lints, the feature lifecycle) share one number sequence and this index. Scaffold the next one with `npm run adr:new -- <name>`.

## Template

Each ADR starts with YAML front matter, then the heading and sections. Keep it to roughly 25–90 lines.

```markdown
---
id: "NNNN"
title: "<short rule-label title>"
status: active
date: YYYY-MM-DD
---

# ADR NNNN — <short rule-label title>

## Rule

Imperative sentence(s) stating what to do or not do, then a few bullets of current specifics.

## Enforcement

The exact command, lint rule or test that enforces it, or `Review only.`

## Why

2–5 sentences.

## Consequences (optional)

Standing consequences only.

## Alternatives rejected (optional, one-liners)
```

Optional front matter keys are `amends`, `amendedBy` and `related`, each an array of four-digit ADR ids: `related: ["0004"]`.

Rules for writing one:

- State what is true now. No counts, snapshots, spec chronology, dated "Revised" appendices or work-package labels. History lives in git.
- Cite only paths and symbols that exist. Use full repo-relative paths.
- A reversed decision gets a new ADR. Mark the old one `status: superseded` with the new ADR in `related`. A narrowing or extension gets `amendedBy` on the old ADR and `amends` on the new one.
- Do not reuse an ID. Gaps in the index are retired or merged records; history lives in git.

## Status legend

| Status       | Meaning                                 |
| ------------ | --------------------------------------- |
| `proposed`   | Under discussion, not yet adopted       |
| `active`     | Adopted and in effect                   |
| `superseded` | Replaced by a later ADR (link provided) |
| `retired`    | No longer relevant                      |

## Index and catalog

The index below and `docs/adr/adr-catalog.tsv` (one TSV row per ADR, queryable with `rg` or DuckDB) are generated from the front matter by `npm run generate:adr-catalog`. Do not edit the index by hand; `npm run lint:adr-catalog` (part of `lint:all`) fails when it is stale or the front matter is invalid.

## Index

<!-- BEGIN GENERATED: adr-index -->
| ID | Rule | Status | Date |
| --- | --- | --- | --- |
| [0001](0001-module-boundary-rules.md) | Four hard module boundaries | active | 2026-06-23 |
| [0002](0002-webview-host-contract.md) | Typed webview/host message contract | active | 2026-06-23 |
| [0003](0003-knowledge-graph-and-search.md) | Knowledge graph and search | active, amended by [0023](0023-headless-vault-engine-and-cli.md) | 2026-06-23 |
| [0004](0004-design-system-and-themes.md) | Design system and themes | active | 2026-06-23 |
| [0005](0005-document-model-and-save-fidelity.md) | Document model and save fidelity | active | 2026-06-23 |
| [0006](0006-webview-ui-construction.md) | Webview UI construction | active | 2026-06-23 |
| [0007](0007-icons-and-visual-assets.md) | Icons and visual assets | active | 2026-06-26 |
| [0008](0008-panels-containers-and-embeds.md) | Panels, containers and embeds | active | 2026-09-21 |
| [0009](0009-agent-docs-and-recipes.md) | Agent documentation, recipes and doc lints | active, amended by [0035](0035-assess-first-spec-writing.md) | 2026-10-01 |
| [0010](0010-logging-and-output-channels.md) | Logging and output channels | active | 2026-10-11 |
| [0011](0011-feature-and-check-registration.md) | Feature and check registration | active | 2026-10-11 |
| [0012](0012-dependency-gates-and-lint-ratchets.md) | Dead-code, dependency and lint-ratchet gates | active | 2026-10-16 |
| [0013](0013-editor-commands-and-chrome.md) | Editor commands and chrome | active | 2026-10-20 |
| [0014](0014-viewers-and-export-pipelines.md) | Viewers and export pipelines | active | 2026-06-26 |
| [0015](0015-product-identity-and-workspace.md) | Product identity and workspace | active | 2026-10-27 |
| [0016](0016-host-agent-mcp-and-ai.md) | Host agent, AI connection and MCP tools | active, amended by [0023](0023-headless-vault-engine-and-cli.md), [0037](0037-cli-path-and-mcp.md) | 2026-08-12 |
| [0017](0017-flow-home-and-vscode-surfaces.md) | Flow Home and VS Code surfaces | active | 2026-10-30 |
| [0018](0018-bundled-agent-skills.md) | Bundled agent skills are folders under skills/, copied to dist/skills/ | active | 2026-11-07 |
| [0019](0019-harness-lifecycle-and-acceptance.md) | Agent harness, feature lifecycle, waves and acceptance | active, amended by [0022](0022-validation-levels-and-cross-platform-e2e.md), [0025](0025-spec-kit-lifecycle-and-agent-evals.md), [0027](0027-superpowers-skills-on-harness.md), [0029](0029-one-home-per-record.md), [0033](0033-release-push-and-marketplaces.md), [0034](0034-harness-state-fragments.md), [0035](0035-assess-first-spec-writing.md) | 2026-11-14 |
| [0020](0020-diagrams-and-side-bundles.md) | Diagrams and side bundles | active | 2026-11-14 |
| [0021](0021-registry-driven-diagram-formats.md) | Registry-driven diagram formats | active, amended by [0024](0024-transparent-long-running-operations.md), [0028](0028-manual-cli-diagram-install.md) | 2026-12-20 |
| [0022](0022-validation-levels-and-cross-platform-e2e.md) | Tiered validation levels and cross-platform E2E | active, amends [0019](0019-harness-lifecycle-and-acceptance.md), amended by [0030](0030-documentation-validation-tier.md) | 2026-12-20 |
| [0023](0023-headless-vault-engine-and-cli.md) | Headless vault engine shared by the editor and CLI | active, amends [0003](0003-knowledge-graph-and-search.md), [0016](0016-host-agent-mcp-and-ai.md), amended by [0037](0037-cli-path-and-mcp.md) | 2026-12-20 |
| [0024](0024-transparent-long-running-operations.md) | Transparent long-running operations | active, amends [0021](0021-registry-driven-diagram-formats.md), amended by [0028](0028-manual-cli-diagram-install.md) | 2026-12-20 |
| [0025](0025-spec-kit-lifecycle-and-agent-evals.md) | Tracked spec lifecycle and agent eval suite | active, amends [0019](0019-harness-lifecycle-and-acceptance.md) | 2026-12-20 |
| [0026](0026-bpmn-element-links.md) | BPMN element links use a Flow extension element | active | 2026-12-20 |
| [0027](0027-superpowers-skills-on-harness.md) | Superpowers discipline on the Flow harness | active, amends [0019](0019-harness-lifecycle-and-acceptance.md) | 2026-12-21 |
| [0028](0028-manual-cli-diagram-install.md) | Manual CLI install for D2 and Graphviz DOT | active, amends [0021](0021-registry-driven-diagram-formats.md), [0024](0024-transparent-long-running-operations.md) | 2026-12-21 |
| [0029](0029-one-home-per-record.md) | One home per record | active, amends [0019](0019-harness-lifecycle-and-acceptance.md), amended by [0034](0034-harness-state-fragments.md), [0035](0035-assess-first-spec-writing.md) | 2026-12-21 |
| [0030](0030-documentation-validation-tier.md) | Documentation validation tier | active, amends [0022](0022-validation-levels-and-cross-platform-e2e.md) | 2026-12-21 |
| [0031](0031-bpmn-io-modeler-engines.md) | BPMN.io modeler engines | active | 2026-12-22 |
| [0032](0032-wikilink-model.md) | One wikilink model: syntax, aliases, fragments and rename repair | active | 2026-12-19 |
| [0033](0033-release-push-and-marketplaces.md) | Auto-push develop and publish releases to both marketplaces | active, amends [0019](0019-harness-lifecycle-and-acceptance.md) | 2026-12-22 |
| [0034](0034-harness-state-fragments.md) | Per-run state fragments for feedback and handoffs | active, amends [0019](0019-harness-lifecycle-and-acceptance.md), [0029](0029-one-home-per-record.md) | 2026-12-22 |
| [0035](0035-assess-first-spec-writing.md) | Assess First Spec Writing | active, amends [0009](0009-agent-docs-and-recipes.md), [0019](0019-harness-lifecycle-and-acceptance.md), [0029](0029-one-home-per-record.md) | 2026-12-22 |
| [0036](0036-theme-modes.md) | Three-mode theme: Daylight, Evening, Night | active | 2026-12-22 |
| [0037](0037-cli-path-and-mcp.md) | CLI on PATH and stdio MCP adapter | active, amends [0016](0016-host-agent-mcp-and-ai.md), [0023](0023-headless-vault-engine-and-cli.md) | 2026-12-24 |
| [0038](0038-finish-queue.md) | Lifecycle gate and finish queue | active, amends [0019](0019-harness-lifecycle-and-acceptance.md) | 2026-12-26 |
| [0039](0039-typed-properties-ephemeral-sheet.md) | Typed properties and ephemeral sheet | active | 2026-12-28 |
| [0040](0040-lazy-loading-and-retained-state.md) | Lazy loading, retained webview state and the eager-JS budget | active | 2026-12-28 |
| [0041](0041-canvas2d-d3-force-graph-engine.md) | Canvas2D d3-force knowledge-graph engine and lazy 2D bundle | active | 2026-12-28 |
| [0042](0042-toolbar-overflow.md) | One measured overflow contract for every toolbar and panel header | active | 2026-12-29 |
<!-- END GENERATED: adr-index -->
