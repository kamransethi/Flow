# Flow Constitution

Flow is a VS Code Markdown editor and knowledge graph whose agent workflow is
defined by the repository harness.

## Core Principles

### I. The harness is the authority

Follow `AGENTS.md`, `harness/HARNESS.md` and the owning spec. A spec, plan,
acceptance checklist, gate stamp and ADR are durable records; chat summaries are
not. No completion claim without the required check on the exact committed HEAD.

### II. Test at the layer that proves the change

Follow `harness/docs/TESTING.md § Which layer verifies your change?`. Write the
focused failing check before the fix or feature where the testing contract
requires it, then make it pass.

### III. One home per record

Feature artifacts live in `specs/<NNN>-<name>/`, decisions in `docs/adr/`, and
factory management in `harness/`. Pre-spec assessments live in
`.specify/assessments/<slug>/`. Do not create a second home for a record.

### IV. Design and architecture are executable

Respect the runtime boundaries, message contracts, design tokens and shared
components in `harness/docs/ARCHITECTURE.md`, `ABSTRACTIONS.md` and `DESIGN.md`.
Prefer existing helpers and recipes over new parallel abstractions.

### V. Preserve data and trust boundaries

Markdown save fidelity (ADR 0005), user data, credentials, CSP and shell/process
seams are safety boundaries. Validate and escape at boundaries; never weaken a
guardrail or skip a hook to make progress.

## Development Workflow

Clarify only decision-changing questions, fact-check claims against the code,
record the understanding, plan the smallest complete change, implement
test-first, review risky paths through `flow-review`, prove the result with
`npm run gate`, and finish through the feature lifecycle.
