---
id: "0001"
title: "Four hard module boundaries"
status: active
date: "2026-06-23"
---

# ADR 0001 — Four hard module boundaries

## Rule

Do not add imports that cross these four boundaries. Communicate across process boundaries only via `postMessage` with types from `src/shared/`.

- `src/shared/` is types-only: no imports from `src/editor/`, `src/features/`, `src/webview/` or `src/core/`.
- `src/webview/**` must not import from `src/editor/` or `src/features/`.
- `src/core/graph/**` and `src/cli/**` must not import `vscode` (ADR 0003, ADR 0023).
- `src/webview/features/X` must not import from `src/webview/features/Y`; route through `src/webview/core/` or `src/shared/`.

## Enforcement

`npm run lint:arch` (`harness/checks/lint-architecture.js`, the source of truth for the full rule set). The four boundaries are the rules `shared-boundary`, `webview-boundary`, `mcp-vscode-import` and `features-cross-import`. Pre-existing layering violations are tracked in the shrink-only `harness/checks/baselines/architecture-baseline.json`.

## Why

The Extension Host (Node, VS Code API) and the Webview (sandboxed Chromium) are different runtimes, so a cross-import fails at runtime or drags `vscode` into Jest. Feature-to-feature imports create hidden coupling that makes refactors unpredictable. Boundaries that are not machine-checked decay, particularly under AI-assisted edits.

## Consequences

- New message types need an entry in `src/shared/messageTypes.ts` first (ADR 0002).
- Webview modules are testable without `vscode`.

## Alternatives rejected

- Convention without enforcement: decays over time.
- Monorepo with separate packages: build complexity for no benefit at this size.
- Path aliases only: help navigation but do not block illegal imports.
