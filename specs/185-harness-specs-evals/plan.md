# Implementation Plan: harness specs and eval framework

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-20

## Approach

Fix the contradiction first (specs tracked, tmp scratch), enforce it with shared
helpers and guardrail lints, then add a minimal Spec Kit-style scaffold and a
transcript-recording agent eval suite. Keep everything in existing harness
layers: helpers in `harness/lib/`, CLIs in `harness/bin/`, checks in
`harness/checks/`, Jest tests in `harness/tests/`, npm aliases in
`package.json`.

## Architecture and contracts

- `harness/lib/specs.js` owns slugify, numbered dirs, mockup copy, relative
  paths and scaffolds; `acceptance.js` reuses them for `mockup:new`.
- `lint-specs.js` reads specs Markdown and tasks; no tmp scratch path
  references, mockup paths under `specs/`, spec-kit FR/AC/task traceability and Implemented tasks.
- `lint-docs.js` expands guidance scanning and validates inline `npm run` and
  `node <script>` commands against `package.json` and repo files.
- `agentEval.js` owns pure task validation/checks/metrics/judge parsing;
  `agent-eval.js` owns git worktrees, transcripts and CLI. Eval tasks are JSON
  with outcome checks, never tool-sequence grading.

## Files and layers

- Harness libs/bin/checks/tests: `harness/{lib,bin,checks,tests}/`.
- Docs and skills: `AGENTS.md`, `harness/docs/*`, `.agents/skills/flow-build/SKILL.md`.
- Specs and evidence: spec folders 181–187 and each spec's acceptance folder.
- Tests: Node-environment Jest in `harness/tests/`.

## Risks and out of scope

- Expanding `lint:docs` may surface pre-existing broken pointers; fix or mark
  `<!-- lint-docs-ignore -->` only for intentionally future paths.
- No live agent trials in the gate; prove the runner with a fake-agent temp git
  repository test.
- Historic mockups 181/182/184 are unrecoverable; mark `(not retained)` rather
  than fabricate.
