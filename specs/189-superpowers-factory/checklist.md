# Requirements checklist: Superpowers discipline on the Flow software factory

- [x] The spec records a concrete owner-facing paraphrase, scope, assumptions/exclusions and the chosen self-contained integration approach.
- [x] Every requirement has a numbered FR id and every acceptance criterion references a valid FR; every task references valid FR/AC ids.
- [x] The factory design assigns a canonical place to entry points, all guide docs, lifecycle scripts, hooks, lints, generators, state, specs, acceptance evidence and evals.
- [x] Understanding enforcement applies to every spec-kit spec, uses a dedicated shrink-only legacy baseline, and tests placeholder, exemption and stale-entry behavior.
- [x] `flow-build`, `flow-debug`, `flow-review` and `flow-wave` have explicit non-competing precedence and completion rules.
- [x] Mandatory review covers shared contracts, security/trust boundaries and harness/agent changes, and this feature retains its own review artifact.
- [x] Eval tasks check artifacts only and do not claim to prove question quality, temporal reproduction order or reviewer independence.
- [x] Documentation slimming preserves unique decision rationale, open work, enforced rules and all resolvable links/commands; `STATE.md` is at most 40 physical lines.
- [x] ADR 0027 and generated catalog outputs are current; no upstream plugin, subagent runner, application code or vendored-skill pruning is included.
- [x] Focused tests, full harness Jest, docs/spec/eval lints and the exact-HEAD gate pass; all tasks are checked before Status: Implemented.
- [x] `feature:finish` records cost, merges into `develop`, runs required tests and removes the feature worktree/branch.
