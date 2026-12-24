---
id: "0029"
title: "One home per record"
status: active
date: 2026-12-21
amends: ["0019"]
amendedBy: ["0034", "0035"]
related: ["0009", "0025", "0027"]
---

# ADR 0029 — One home per record

## Rule

Every record type has one home, by kind:

- **Decisions — `docs/adr/` only.** App and harness ADRs share one folder, one number sequence, one generated index (`docs/adr/README.md`) and one generated catalog (`docs/adr/adr-catalog.tsv`). `npm run adr:new -- <name>` scaffolds the next free number with valid front matter and refreshes the index and catalog. There is no second ADR folder.
- **Feature artifacts — `specs/<NNN>-<name>/` only.** Spec, plan, tasks, checklist, mockup HTML, research notes, acceptance artifacts (`acceptance/`: frame manifests, checklists, evidence JSON, screenshots) and the run's cost row (`cost.md`) live in the owning spec folder. There is no separate acceptance folder under `harness/`; `harness/docs/ACCEPTANCE.md` stays the format guide.
- **Software management — `harness/` only.** `harness/state/STATE.md` (curated live handoff), `harness/state/handoffs/` (one file per session, ADR 0034), `harness/state/branches/` (per-branch notes), `harness/state/feedback/` (one file per run's friction row, ADR 0034), `harness/config/` (gate and wave manifests), `harness/checks/` and `harness/tests/` own the running of the factory, not any one feature.

The harness no longer keeps a central cost ledger: each `feature:finish` appends its row to the owning spec's `cost.md` after the merge. Feedback fragments under `harness/state/feedback/` are the harness's self-evaluation: one file per finished run (date, spec, friction note or `none`, optional proposed fix); repeated friction graduates into `STATE.md` Next or a fix spec.

## Enforcement

`npm run lint:adr-catalog` validates one ADR folder and the generated index/catalog; `npm run lint:acceptance` validates acceptance artifacts under the owning specs; `harness/tests/adrCatalog.test.ts`, `harness/tests/adrNew.test.ts`, `harness/tests/acceptance.test.ts` and `harness/tests/finishFeature.test.ts` cover the moved homes and the per-spec cost row; `harness/tests/factorySkills.test.ts` asserts the finish-time feedback step. Friction quality is instructional, not checked.

## Why

Specs 185, 189 and 192 each fixed mechanics but left record placement split: ADRs in two folders, acceptance evidence in a separate harness folder, cost in a central `COSTS.md`, and a multi-folder README describing an exception. Two homes per record type is the drift that kept forcing harness rewrites: the agent had to remember which of two places owned a record, and per-feature data in shared management files caused merge conflicts (`COSTS.md` in spec 192). One home per record — decisions in `docs/adr/`, everything about a feature in its spec, everything about running the factory in `harness/` — makes the location a rule instead of a lookup.

## Consequences

- Making an ADR is one command (`npm run adr:new -- <name>`); the writer fills Rule, Enforcement and Why and sets `status: active` when adopted.
- The retired central cost ledger stays in git history; aggregate cost is a search over the per-spec `cost.md` files.
- Two branches finishing the same spec could conflict on that spec's `cost.md`; a spec is owned by one branch at a time, and the conflict stays inside the owning spec instead of the shared base ledger.
- An unassociated feature branch is refused by `feature:finish` with the fix named, instead of writing cost with nowhere to belong.
- `AGENTS.md`, `harness/HARNESS.md`, `harness/README.md`, `harness/docs/WORKFLOW.md` and `harness/docs/ACCEPTANCE.md` name the single homes; `lint:docs` keeps their paths resolving.

## Alternatives rejected

- Keep the two-folder ADR split: two homes for one record type.
- Keep a separate acceptance folder under `harness/` for UI proof: per-feature evidence outside the spec that owns it.
- Keep the central `COSTS.md` ledger: per-feature data in a shared state file that conflicts on parallel finishes.
- A gate level that judges friction quality: a lint cannot judge prose.
