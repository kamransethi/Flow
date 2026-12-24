---
id: "0010"
title: "Logging and output channels"
status: active
date: "2026-10-11"
---

# ADR 0010 — Logging and output channels

## Rule

Every extension-host feature logs through the single shared `Flow` channel in `src/core/logger.ts`. Do not create another `OutputChannel` or use `console.*` for operational output. Exception: a long-running operation that streams subprocess output may use its own `Flow: <Feature>` channel.

### General logging

- `logInfo(scope, message)` and `logWarn(scope, message)` write a channel line only; never a toast.
- `logError(scope, message, opts?: { toast?: boolean })` writes a line and, unless `toast: false`, shows an error toast with a **Show Output** action that reveals the channel. Pass `{ toast: false }` when the call site already shows its own failure UI.
- `onLogSeverity(handler)` fires for every `logWarn`/`logError`, never `logInfo`. `src/features/loggingStatusBar.ts` subscribes and tracks the worst unacknowledged severity (`none -> warn -> error`); a click reveals the channel and resets it. This is the only coupling between logger and status bar; the logger knows nothing about the status bar.
- Use `logError` for operation-level failures and `logWarn` for recoverable per-item issues in bulk operations.

### Streamed subprocess output

- A long-running operation that streams subprocess output may create its own channel named `Flow: <Feature>` (`Flow: <Feature>: <Sub-area>` for a sub-area).
- The channel receives a header per run, each phase, every command line with its verbatim output, and the final error.
- Its failure toast offers **Open Output**, which reveals that channel.
- An operation-level failure still goes through `logError`, so the status bar severity indicator tracks it.
- Current channels: `Flow: Plugins` (`src/features/plugins/pluginOutput.ts`). The pattern is documented in `harness/docs/ABSTRACTIONS.md` § Long-running operations.

## Enforcement

`npm run lint:arch` rules `host-console` and `output-channel` block new `console.*` call sites and output channels outside the logger and the streamed-subprocess exception (shrink-only baseline). Nothing otherwise blocks `createOutputChannel`.

## Why

Failures from a missing `uv`, `python` or `node`, or a broken proxy, are hard to diagnose without one place to look. A single channel plus a severity indicator makes failures discoverable without changing each feature's own UI. `uv`, `pip`, `git` and plugin scripts emit hundreds of lines per run; mixed into `Flow` they bury every other feature's lines and make the one failing run hard to find.

## Consequences

- Severity classification is a per-call-site judgment; nothing stops over- or under-classifying.
- The status bar indicator is additive: call sites keep their existing toasts.
- `createOutputChannel` outside `src/core/logger.ts` is legitimate only for streamed subprocess output.
