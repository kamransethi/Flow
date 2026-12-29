---
name: flow-review
description: Bounded fresh-agent review for changes touching shared contracts, security or trust boundaries, the harness or .opencode/agents — one reviewer, a retained review.md artifact and blocking critical findings.
---

# flow-review

Independent review of risky changes. It runs after focused implementation
checks and before the gate/finish; it does not replace the gate, and a
failing gate is never fixed by review prose.

## Triggers

- **Mandatory:** changed files under `src/shared/`; `harness/`;
  `.opencode/agents/`; security and trust boundaries including
  `src/editor/webviewShell.ts`, `src/core/graph/uvRuntime.ts`,
  `src/core/graph/diagramCli.ts`, CSP, auth, credential and secret handling, and
  equivalent newly discovered boundaries.
- **Optional:** the owner requests it, or the implementer identifies unusual
  risk elsewhere.

Inventory the actual changed files against these categories rather than
assuming the list is exhaustive for new security boundaries.

## Reviewer

Dispatch one bounded fresh subagent (see `AGENTS.md § Token budget`) and give
it the spec and plan, the exact diff/base SHA, connected files, focused test
evidence and a short report contract. Ask it to review correctness, callers,
data loss and security, test sufficiency and unnecessary complexity. It
reports findings only: it does not implement changes and does not spawn more
agents. Never spawn a reviewer for the reviewer.

Put this line in the brief: host shell is Windows PowerShell 5.1 — no `&&`,
`sed`, `head`, `wc`; chain with `;`, use the read/grep tools, `rg -g '<glob>'`
for globs; an empty `rg` result exits 1 without being an error. Each shell
mistake costs a call of the bounded budget.

## Artifact

Write `review.md` in the owning spec folder with:

- changed-file scope and base SHA (the exact reviewed diff);
- reviewer session/context and the files inspected;
- findings with severity and `file:line`;
- resolutions (or explicit owner disposition) for each finding;
- tests run and residual risk.

## Blocking findings

Critical or high findings involving correctness, security, data loss or
broken contracts must be fixed and re-reviewed, or explicitly dispositioned
by the owner, before completion. Lower findings may be deferred with
rationale.

## Limits

A review artifact is evidence of the recorded review, not cryptographic proof
that an independent agent ran it. Do not claim more than the artifact shows.
