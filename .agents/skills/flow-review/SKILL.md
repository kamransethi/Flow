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

Run `npm run check:review-model` first. Dispatch one bounded fresh
`flow-reviewer` agent (`.opencode/agents/flow-reviewer.md`, pinned to
`openrouter/~z-ai/glm-flash-latest`; see `AGENTS.md § Token budget`) and give
it the spec and plan, the exact diff/base SHA, connected files, focused test
evidence and a short report contract. Ask it to review correctness, callers,
data loss and security, test sufficiency and unnecessary complexity. It
reports findings only: it does not implement changes and does not spawn more
agents. Never spawn a reviewer for the reviewer.

For every changed surface, require the reviewer to find existing tests,
fixtures and specs that still assert the old behaviour and report the test
updates needed (or confirm none exist) — a stale test is a review finding, not
just a gate failure. The reviewer writes its own artifact: pass the worktree
path when the session Location is the main checkout.

A failed dispatch is a blocker to report, never a reason to skip the review.
If the reviewer cannot complete the review, it writes nothing; fix the model
or provider and dispatch again.

Put this line in the brief: host shell is Windows PowerShell 5.1 or a POSIX
shell — prefer the read/grep tools over shell and avoid `sed`, `head`, `wc`;
on PowerShell there is no `&&` so chain with `;`; pass globs as
`rg -g '<glob>'`; an empty `rg` result exits 1 without being an error. Each
shell mistake costs a call of the bounded budget.

## Artifact

The reviewer writes `review.md` in the owning spec folder (append a new
section when the file already exists; never rewrite earlier sections) with a
metadata block:

```markdown
- **Base**: <merge-base sha>
- **Head**: <reviewed commit sha>
- **Reviewer**: <session id or "flow-reviewer">
- **Model**: openrouter/~z-ai/glm-flash-latest
- **Verdict**: pass | needs-changes
```

Then include:

- changed-file scope and base SHA (the exact reviewed diff);
- reviewer session/context and the files inspected;
- findings with severity and `file:line`;
- resolutions (or explicit owner disposition) for each finding;
- tests run and residual risk.

`Verdict: needs-changes` needs an `Owner disposition` line; otherwise fix and
re-review until `pass`.

## Gate check

`npm run lint:review` is a gate level (not part of `lint:all`). When changed
files touch a mandatory trigger path, it requires a `review.md` metadata block
whose `Base` matches the merge-base, whose `Head` is an ancestor of HEAD, and
after which only `specs/` or `harness/state/` changed. Code changed after
`Head` invalidates the review; re-review and record the new `Head`.

## Blocking findings

Critical or high findings involving correctness, security, data loss or
broken contracts must be fixed and re-reviewed, or explicitly dispositioned
by the owner, before completion. Lower findings may be deferred with
rationale.

## Limits

A review artifact is evidence of the recorded review, not cryptographic proof
that an independent agent ran it. The gate check proves the artifact exists
and covers the diff, not reviewer independence. Do not claim more than the
artifact shows.
