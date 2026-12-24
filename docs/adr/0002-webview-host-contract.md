---
id: "0002"
title: "Typed webview/host message contract"
status: active
date: "2026-06-23"
---

# ADR 0002 — Typed webview/host message contract

## Rule

Every webview-to-host message is typed through `src/shared/messageTypes.ts`. Never send a raw-string message type and never send a non-serialisable value (functions, class instances, Buffers) across `postMessage`.

### Webview → host

- Add the key to `MessageType` and the payload to `WebviewToHostPayloadMap` (or `HostToWebviewPayloadMap`).
- Handle it in `src/editor/handlers/<name>Handler.ts`, which exports `plugin: HostPlugin` (`src/editor/hostPlugin.ts`: `register(router, ctx)` calls `router.register(MessageType.FOO, handler)`); add the plugin to `src/editor/handlers/index.ts`.
- Send from the webview with `postTypedMessage<T>(type, payload)`.
- Add unit tests for both the handler and the webview sender.

### Host → webview

- A webview feature registers the host messages it consumes in its own module through `onHostMessage`. Do not add a `case` for a feature message to the `switch` in `src/webview/core/messageHandler.ts`, and do not import features from webview core to dispatch.
- Typed registration: `onHostMessage<K extends keyof HostToWebviewPayloadMap>(type, handler)` in `src/webview/core/hostMessageRouter.ts` (plus an untyped overload for unmapped types); `dispatchHostMessage(message, ctx): boolean`.
- Several handlers may register for one type; a throwing handler is isolated.
- Handlers get the editor and VS Code API through `HostMessageContext` (`getEditor`, `vscode`, `getCurrentFrontmatter`) at dispatch time, so registration at module load never needs the editor.
- `setupMessageHandler` keeps the one window `message` listener. Its `switch` handles only editor-lifecycle types and forwards the rest to `dispatchHostMessage` in `default:`.
- Where only the latest requester should get a reply (a dialog waiting for data), use `setHostResponder(type, handler | undefined)`, not `window.__*Callback` globals.
- A module that registers handlers must be imported statically (features: `src/webview/features/index.ts`); esbuild evaluates dynamic `import()` lazily and the handlers would not exist yet.
- Add the payload to `HostToWebviewPayloadMap` to get a typed handler.

## Enforcement

- `npm run lint:message-contracts` (`harness/checks/lint-message-contracts.js`) and the `handler-test-coverage` rule of `npm run lint:arch`.
- `npm run lint:arch` rule `webview-core-inversion` (shrink-only baseline in `harness/checks/baselines/architecture-baseline.json`) blocks webview core importing feature modules.
- Tests import the owning module and dispatch through `dispatchHostMessage`.

## Why

The two runtimes share no memory, so the message type string is the only contract. Raw strings make a rename on one side a silent runtime failure; a single typed map makes it a compile error and gives one place that lists everything the system can do. One central webview switch made webview core import every feature and edit core for each new message; the extension host already solved this with `MessageRouter` + `HostPlugin` (`src/editor/messageRouter.ts`, `src/editor/hostPlugin.ts`), and the webview mirrors it.

## Consequences

- `src/shared/messageTypes.ts` is the complete IPC surface; tests can import its constants without `vscode`.
- `src/core/eventBus.ts` is extension-host-only and must not be used across the boundary.
- Step-by-step contract: `harness/docs/ABSTRACTIONS.md` § The message contract.
- Registration is a load-time side effect, like `registerEditorFeature` and `registerDoctorCheck` (ADR 0011).

## Alternatives rejected

- Typed RPC libraries (comlink, trpc): need worker/iframe targets that VS Code webviews do not offer.
- A cross-boundary event bus: hides the serialisation requirement.
- GraphQL over postMessage: a query layer the types already make unnecessary.
