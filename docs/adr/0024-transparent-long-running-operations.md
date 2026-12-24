---
id: "0024"
title: "Transparent long-running operations"
status: active
date: "2026-12-20"
amends: ["0021"]
amendedBy: ["0028"]
related: ["0010"]
---

# ADR 0024 — Transparent long-running operations

## Rule

A user-triggered operation that can take more than a moment must acknowledge the click immediately, show what it is doing, and always finish with a visible success or failure. Never leave a pending control waiting on a host call that may have finished, thrown or silently stalled.

- **Immediate acknowledgement and one shared operation.** Start the pending UI synchronously, disable the triggering action, and coalesce duplicate clicks on the same target into one host operation. Every waiting surface receives the same progress updates; the host owns the single job.
- **Visible phases and progress.** Name the current phase and show percentage/transferred bytes when the size is known, or an indeterminate bar when it is not. Use the shared `createInlineProgress` / `InlineProgress` primitives through `createInlineError` / `InlineError`; do not build a one-off spinner or status layout. Long operations report phases through the shared operation log and, for webview-facing work, a typed progress payload kept plain JSON in `src/shared/`.
- **Terminal result on every path.** The host wraps the work so an unexpected exception becomes a logged failure result, and posts the terminal result even when the originating webview has gone away. The webview resolves the pending state on success or failure, never leaving the action spinning. A failure states the cause, includes actionable detail and offers next steps; a success reflects the new state.
- **Progress resets liveness, not patience.** Client timeouts are inactivity timeouts reset by each progress message, not a single fixed wait for a silent host; when progress stops for a minute the client fails with an explanation instead of spinning forever.
- **Shared host feedback.** User-triggered long operations run through `startLongRunningOperation` (`src/core/longRunningOperation.ts`), which owns status-bar progress, output header/phase/command lines, and the terminal toast with **Open Output**; custom feature channels plug in as the log sink. Background work stays on Flow status items.
- **Host logging.** Log the start/refusal, each phase, terminal result and failure through `src/core/logger.ts` (the Flow output channel) or the feature's channel so a stuck or failed operation can be diagnosed without the UI.
- **Throttled transport.** Stream progress from the work itself through `onLog` or progress callbacks, throttle high-frequency updates where the host forwards them to a webview, and keep message payloads plain JSON in `src/shared/`.

## Enforcement

- `src/__tests__/core/longRunningOperation.test.ts` checks the shared operation helper's logging and terminal feedback.
- `src/__tests__/webview/shared/cliDiagramClient.test.ts` checks the render inactivity timeout and the silent-host failure.
- `src/__tests__/webview/ui/uiStatus.test.tsx` checks the shared `InlineError` progress rendering and DOM/React parity.
- `npm run lint:arch` rule `long-running-operation` rejects raw `setStatusBarMessage` / `withProgress` bypasses outside documented exceptions.

## Why

A pending button that ignores a click, a five-minute timeout with no feedback, and a host exception that never posts a result all look identical to the user: broken. Wrapping every host path into a terminal, logged result makes the operation trustworthy and diagnosable, while reusing the shared progress/error primitives keeps it accessible and consistent across surfaces. The inactivity timeout protects against a dead host without cutting off a legitimately slow operation that is still making progress.

## Consequences

- Plugin environment installs (`src/features/plugins/pythonEnv.ts`, `src/features/plugins/pluginOutput.ts`), document export and Save to Git are the reference implementations; new long operations should follow their message and state shape.
- Adding a new progress field means updating its payload, host producer, client and shared model together.
- Progress listeners must remain best-effort: a listener failure cannot abort the host operation.

## Alternatives rejected

- A fixed long timeout with no progress: slow operations still fail and fast failures still feel hung.
- Per-surface timers and spinners: duplicate state machines drift and each new host path can forget the failure result.
- Logging only from the webview: the output channel belongs to the host, and a closed webview must not lose the diagnosis.
