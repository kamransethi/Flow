---
id: "0011"
title: "Feature and check registration"
status: active
date: "2026-10-11"
---

# ADR 0011 — Feature and check registration

## Rule

### Extension-host features

Wire every extension-host feature as a `FeatureActivator` in `src/features/activation/` and add it to `FEATURE_ACTIVATORS` in `src/extension.ts`. Do not add inline registration code to `activate()`.

- `FeatureActivator` (`src/core/featureActivator.ts`): `{ id: string; activate(ctx: ActivationContext): void | Promise<void> }`. `ActivationContext` has `extensionContext` and `subscribe(...disposables)`.
- `activateFeatures(list, extensionContext)` runs the list in order. An async activator is not awaited; its rejection is logged through `core/logger.ts`, not thrown. A synchronous throw propagates.
- Features register their own commands; an activator is a thin wrapper around the feature's existing entry point.
- Shared services stay in `core/` modules and are imported directly, not threaded through `ActivationContext`. Keep the context at two members until a service needs lifecycle control.
- List order is load-bearing: logging before any feature logs; `UpdateChecker` and `AutoInstaller` before the update status bar; the editor provider after updates; link guardians and the indexer after `FlowGraph.registerCommands`; status bars after the flow stages.
- Module-level side effects run when each activator module is first imported.

### Doctor checks

A subsystem that depends on a host prerequisite registers a `DoctorCheck` next to the code it checks. Checks only inspect and report; never add auto-fix.

```typescript
// src/services/doctorChecks.ts
interface DoctorCheckResult { status: "pass" | "warn" | "fail"; detail: string; fixHint?: string }
interface DoctorCheck { id: string; label: string; priority: number; run(): Promise<DoctorCheckResult> }
function registerDoctorCheck(check: DoctorCheck): void;
function runAllDoctorChecks(): Promise<(DoctorCheck & { result: DoctorCheckResult })[]>;
```

- Register at module level in the owning module; there is no central list.
- `registerDoctorCheck` throws on a duplicate `id`. A `run()` that rejects becomes that check's own `"fail"`. Results sort by `priority`.
- `fixHint` tells the user what to do; remediation stays in each subsystem's existing install flow.
- The Doctor settings page (`src/webview/settings/pages/doctorPage.ts`, `src/webview/chrome/settings/pages/DoctorSection.tsx`) runs every check on open and on re-run.
- The background run is in `src/features/activation/doctor.ts`. It reports `fail`/`warn` via `logError(..., { toast: false })` / `logWarn` (ADR 0010).
- The module registering a check must be statically imported from the activation graph, or the background run misses it.

## Enforcement

- `src/__tests__/extension.activatorOrder.test.ts` pins the activator order; update it when you deliberately reorder.
- Doctor checks: review only.

## Why

`activate()` wired features in seven different shapes with inline commands, so new features copied the nearest neighbour and the load-bearing order lived only in statement order. One typed shape with an `id` makes order visible, testable and attributable in error logs. Prerequisites (`uv`, `python`, `node`, `gh`, Chrome, diagram CLIs) span unrelated subsystems, and users had no single place to check their environment; co-locating each check with its subsystem keeps it from drifting.

## Consequences

- Adding a feature is one file plus one list entry.
- Doctor checks carry a `priority`, so display order does not depend on import order; a new prerequisite gets coverage with one `registerDoctorCheck` call, and the Doctor page is the runtime view of all checks.

## Alternatives rejected

- Plain `activateX(ctx)` functions: no `id`, so no ordering test or error scope.
- A registry with `dependsOn` ordering: every constraint is expressible as list position.
- Services on `ActivationContext`: two services do not justify a service locator.
