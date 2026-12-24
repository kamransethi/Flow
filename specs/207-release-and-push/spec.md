# Feature Specification: release-and-push

**Spec**: `207-release-and-push`
**Mockup**: `(manual)`
**Created**: 2026-12-22
**Status**: Implemented (2026-12-22)
**Workflow**: spec-kit

## Sections

- Understanding
- Approaches considered
- Problem
- User scenarios
- Requirements
- Clarifications
- Acceptance criteria
- Out of scope
- Testing
- Files

## Understanding

<!-- Fill before implementation: record the goal, scope, assumptions/exclusions and the owner's confirmed paraphrase. -->
- **Goal**: Make the harness push landed `develop` commits to the remote automatically, and turn `npm run release` into a complete release pipeline that cuts from `develop`, verifies docs/dependencies/credentials, builds a VSIX for selected product IDs, tags/pushes/creates the GitHub Release, and publishes to the VS Code Marketplace and Open VSX.
- **Scope**: Rebrand the current tree to the new publisher `flux-software` with extension `flux-software.flow` (display name Flow, publisher display name Flux Software), preserving the `gpt-ai-markdown-editor` technical name only through the generic `--product-id` release parameter; scrub personal-name text and old GitHub/Pages URLs to `flux-software`; auto-push lifecycle commands; release credentials, product IDs, docs/changelog checks, dual-registry publish, workflow trigger fix, release skill, ADR and tests.
- **Assumptions / exclusions**: The owner creates the new Marketplace publisher/Open VSX namespace and stores PATs under per-publisher keys in `CREDENTIALS.env`; the owner moves the GitHub repository to `flux-software/Flow`; `gh` CLI is installed and authenticated by the owner; git history is not rewritten; the docs site copy that says "Flux" is out of scope; publishing is irreversible per registry version, so failures print recovery commands instead of automatic rollback.
- **Confirmed paraphrase**: Owner chose path B (new publisher, new extension ID), `flux-software.flow`, auto-publishing in addition to a requested legacy VSIX built through a generic repeatable `--product-id <publisher>.<name>` parameter, automatic publishing to both Marketplaces, full personal-name scrub to `Flux Software` including GitHub/Pages URLs, and future commits authored as `Flux Software` with the existing email.

## Approaches considered

- **Option 1 (chosen)**: Restore/rebrand the package identity to `flux-software.flow`, keep a repeatable `--product-id` list on the release script to build and publish the same source/version under any `<publisher>.<name>`, resolving PATs by publisher suffix with an unsuffixed fallback. Legacy publishing goes through the same automatic registry publish step.
- **Option 2 (rejected)**: Keep the old publisher ID and only change display names; preserves auto-updates but cannot remove the old personal username from IDs/URLs.
- **Option 3 (rejected)**: Separate ad-hoc scripts for legacy packaging/publishing; duplicates release ordering, gate, credentials and failure handling.

## Problem

The harness commits on `develop` locally but never pushes; `release.mjs` only cuts a GitHub Release/docs deploy and explicitly excludes marketplaces; credentials are not loaded; docs/dependency/changelog checks are incomplete; personal name and old URLs remain across the tree; the docs workflow races the GitHub Release creation.

## User scenarios

- As the owner, after a feature or wave finishes I want `develop` pushed automatically so my remote stays current without asking.
- As the owner, I ask the agent to release and want it to inspect commits since the last tag, update the changelog for skipped/vibecoded work, show the notes/version, then run one command that publishes the new ID and optionally legacy IDs to Marketplace and Open VSX.
- As the owner, I want no personal name in the public extension metadata/URLs and Future commits authored as Flux Software.

## Requirements

- **FR-001**: The package identity is `publisher: "flux-software"` and `name: "flow"` (extension ID `flux-software.flow`, display name Flow), README/marketplace/Open VSX links use `flux-software.flow`, and current-tree GitHub/Pages URLs point to `flux-software/Flow` and `flux-software.github.io/Flow`; no current-tree occurrence of the owner's personal name or old personal GitHub/Pages URLs remains (legacy product-ID plumbing/tests use a generic `legacy-publisher` placeholder).
- **FR-002**: `feature:finish`, `wave:finish` and `wave:next` push `develop` after successful commits (including manifest state commits), with push failure reported clearly with a raw recovery command and no force-push/rewrite/`main` push; the wave agent instructions and permissions allow the direct develop-side push; AGENTS/WORKFLOW document auto-push.
- **FR-003**: `scripts/release.mjs` preflights a clean `develop` in sync with `origin`, fetched tags with no existing local/remote target tag, installed/in-sync dependencies (`npm ls --depth=0`, local `vsce`/`ovsx`), `gh` installed/authenticated, passing `docs:build`, and credentials loaded from `CREDENTIALS.env` (or env overrides) per publisher; PATs are verified for each selected product's publisher/namespace before the gate and never logged or passed as command-line arguments.
- **FR-004**: `npm run release` accepts repeatable `--product-id <publisher>.<name>` values; omitted uses the package.json identity; supplied values are the exact set built and auto-published. `--dry-run` prints next version, changelog notes, commits since the last release tag and selected identities without writing/building/pushing.
- **FR-005**: Release builds the release bundle once, packages one VSIX per selected identity (extra identities by temporarily swapping package.json publisher/name and restoring it), commits/tags/pushes `develop` and the tag, creates the GitHub Release with the primary VSIX, and publishes each identity's VSIX to both the VS Code Marketplace and Open VSX with `--skip-duplicate`; partial failures print exact retry commands without token values.
- **FR-006**: The release requires a non-empty CHANGELOG `[Unreleased]`, `--dry-run` exposes commits since the last tag, and a new `flow-release` skill instructs the agent to reconcile commits (including work that skipped Flow development), review docs delta, show notes/version/identity choices for approval, then run the release.
- **FR-007**: `.github/workflows/release-docs.yml` triggers on `release: published` (plus `workflow_dispatch`) so the site deploys after the VSIX asset exists; `WORKFLOW.md`, `AGENTS.md`, `.opencode/agents/flow-wave.md`, `.agents/skills/flow-release/SKILL.md`, `harness/README.md` as needed, and a new ADR (amending ADR 0019) document the release/push rules and `ovsx` devDependency.
- **FR-008**: Focused harness Jest tests cover the push helper/failure behavior, credential resolution and no-leak errors, product-ID parsing/VSIX paths/identity override planning, and updated packaging/URL/installer tests pass; the gate is green.

## Clarifications

- New publisher ID `flux-software` (display name `Flux Software`); new extension `flux-software.flow` (display name `Flow`).
- `--product-id <publisher>.<name>` is a repeatable set: exactly the supplied IDs are built/published, the set must include the package identity as the primary product, default is package.json identity. The common legacy example is `legacy-publisher.gpt-ai-markdown-editor`.
- Legacy VSIX is published automatically like any selected product ID; it is not attached to the GitHub Release (only the primary VSIX is, so `latest.vsix` remains the primary).
- Future git commits use repo-local `user.name = Flux Software` with the existing email.
- GitHub/Pages URLs are rewritten to `flux-software/Flow`; the owner moves/creates the repo and Pages there.

## Acceptance criteria

- **AC-001** (FR-001): Packaging/identity tests and a repository scan confirm `package.json` publisher/name, links, URLs and current-tree personal-name removal; affected service/url/about tests pass.
- **AC-002** (FR-002): Harness tests prove the push helper runs `git push origin <base>` without force, reports a failure with recovery and callers push on finish/wave paths; wave CLI/runner tests pass.
- **AC-003** (FR-003): Credential/product tests prove env/file key lookup, publisher-suffix preference + fallback, missing-key errors without values, and release dry-run preflight ordering; no token appears in command logs/args.
- **AC-004** (FR-004): Release helper tests prove repeatable product IDs/default selection, legacy VSIX path/identity swap and restore, and dry-run output includes commits since last tag.
- **AC-005** (FR-005): Release publish helpers invoke `vsce`/`ovsx` with `--packagePath`, `--skip-duplicate`, and tokens only via child env; failure output names the remaining retry step without tokens.
- **AC-006** (FR-006): `flow-release` skill exists and is referenced; changelog guard/docs checks and dry-run commit list are present.
- **AC-007** (FR-007): Workflow trigger is `release: published`; docs/ADR/skill updated; `npm run lint:docs`, `lint:specs`, `lint:adr-catalog` pass.
- **AC-008** (FR-008): Focused `npm run test:harness`, `npm test -- <affected>`, `npm run gate` green and stamped on HEAD.

## Out of scope

- Creating registry accounts/namespaces, PATs, moving the GitHub repository or rewriting git history.
- Renaming docs-site copy that currently says "Flux".
- Redesigning the Marketplace publisher/Open VSX onboarding.

## Testing

- Layer: `harness/docs/TESTING.md § Which layer verifies your change?` — Layer 1 Jest for pure helper tests, harness Jest for scripts/push/release helpers; updated unit/architecture tests for URL/identity changes; packaging smoke via `npm run vsix`/release dry-run checks.
- Proof: `npm run test:harness`, affected Jest files (`src/__tests__/services/updateChecker.test.ts`, `autoInstaller.test.ts`, `architecture/packaging.test.ts`, `webview/ui/auxToolbarAbout.test.tsx`, `features/home/flowHome.test.ts`, `shared/productIdentity.test.ts` as needed), `npm run lint:docs`, `npm run lint:specs`, `npm run lint:adr-catalog`, `npm run gate`.
- `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `package.json`, `package-lock.json`, `README.md`, `LICENSE.md`, `CONTRIBUTING.md`, `SECURITY.md` | New identity `flux-software.flow`, `ovsx` devDependency, URLs and author text |
| `docs/site/` config, pages, install scripts, `src/shared/urls.ts`, `src/services/updateChecker.ts`, `src/services/autoInstaller.ts`, source/test `Author:` headers | `flux-software/Flow` repository/Pages URLs and `Flux Software` naming |
| `harness/lib/gitPush.js`, `harness/bin/finish-feature.js`, `harness/bin/chain-next.js`, `harness/bin/wave-finish.js`, `harness/lib/waveRunner.js` | Auto-push after verified finish/wave manifest commits |
| `scripts/release.mjs`, `scripts/lib/releaseCredentials.js`, `scripts/lib/releasePlan.js`, `scripts/package.js` | Release preflight, product IDs, credentials, build/publish flow and dry-run |
| `.github/workflows/release-docs.yml`, `.opencode/agents/flow-wave.md`, `.agents/skills/flow-release/SKILL.md`, `.agents/skills/flow-docs/SKILL.md` | Release-triggered docs deploy, push permissions and release workflow guidance |
| `AGENTS.md`, `harness/docs/WORKFLOW.md`, `harness/docs/TESTING.md`, `harness/githooks/pre-push` | Auto-push/release rules and hooks |
| `docs/adr/0019-harness-lifecycle-and-acceptance.md`, `docs/adr/0033-release-push-and-marketplaces.md`, `docs/adr/README.md`, `docs/adr/adr-catalog.tsv` | Amendment and new release ADR/catalog |
| `harness/tests/gitPush.test.ts`, `harness/tests/releaseCredentials.test.ts`, `harness/tests/releasePlan.test.ts`, affected `src/__tests__` identity/URL tests | Layer 1/harness proofs |
