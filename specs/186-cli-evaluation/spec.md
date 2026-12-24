# Feature Specification: headless CLI evaluation

**Spec**: `186-cli-evaluation`
**Mockup**: `(manual)`
**Created**: 2026-12-20
**Status**: Implemented (2026-12-20)
**Workflow**: record

## Sections

- Problem
- Method
- Findings
- Outcome
- Files

## Problem

The headless CLI (ADR 0023) shipped a guide and sample vault without an
independent agent-driven evaluation of whether an external agent could learn and
use every command from `flow help` alone. The original evaluation notes lived in
untracked scratch and were not available to later sessions.

## Method

Four isolated subagents tested separate copies of `samples/feature-tour` with
their own cache, restricted to `flow help` and forbidden from reading repository
source, tests, docs or ADRs. Scopes: read basics, graph reads, writes, and global
UX. The full report and feature matrix are in [evaluation.md](evaluation.md);
spike validation and benchmark notes are in [spike-notes.md](spike-notes.md).

## Findings

The report records ten risk areas (sample/default file-type mismatch, silent
flag fallbacks, exit-code semantics, inconsistent totals/paging, read/write
output convention, CSS hex colours parsed as tags, orphan/suggestion noise,
write fidelity edges, cache refresh cost and help discoverability) plus the
feature PASS/PARTIAL matrix.

## Outcome

The findings from the original evaluation were fixed in `8b5a397` and
`9b37dba`: `.markdown`/`.htm` are indexed by default, hex colours are no longer
tags, CLI flags/values are validated, totals/paging and suggestions are
consistent, write edge cases are hardened, and per-command help was added. The
evaluation is now tracked here for future regression tasks and follow-ups.

## Files

| File | Role |
| --- | --- |
| `specs/186-cli-evaluation/spec.md` | This evaluation record |
| `specs/186-cli-evaluation/evaluation.md` | Evaluation method, matrix, verdict and findings |
| `specs/186-cli-evaluation/spike-notes.md` | Prototype validation and benchmark notes |
