---
name: flow-debug
description: Systematic debugging for a defect or unexpected behaviour — capture evidence, reproduce, isolate the root cause, add a focused regression check, fix once and verify before returning to flow-build.
---

# flow-debug

Use this when behaviour is defective or unexpected. Reproduction and
root-cause isolation come before the fix; return to `flow-build` for approval
if the fix changes the approved plan or scope, and after verification for
mandatory `flow-review`, the gate and finish.

1. **Capture the gap.** Record observed versus expected behaviour and the
   exact environment, inputs and steps (fixture, settings, platform, command).
2. **Reproduce.** Build the smallest reliable failing test, script or
   existing harness run. If reproduction is impossible, stop and state what
   evidence is missing instead of guessing a fix.
3. **Isolate the root cause.** Trace every caller of the failing path and fix
   the root cause once in the shared code where appropriate; do not patch each
   symptom independently.
4. **Record it.** Write the reproduction, root-cause hypothesis and evidence,
   and the chosen regression check into the owning spec (`debug.md`, or a
   linked section of `spec.md`; use `debug.md` when following the eval
   convention).
5. **Fix test-first.** If the root cause or fix changes the approved plan or
   scope, return to `flow-build` for approval before editing. Otherwise write
   or watch the focused regression check fail when the testing contract
   permits, implement the smallest root-cause fix, then watch the same check
   pass. Preserve validation, security and error handling; no unrelated
   refactor.
6. **Verify and return.** Run the matched verification from
   `harness/docs/TESTING.md`, then return to `flow-build` for mandatory
   `flow-review`, the gate and finish.

**Docs, comments and typos exception:** when a code reproduction is
nonsensical, identify the broken reference or statement and use the relevant
documentation check (`npm run lint:docs`, `npm run lint:specs`, ADR catalog
check and so on) as the proof instead.
