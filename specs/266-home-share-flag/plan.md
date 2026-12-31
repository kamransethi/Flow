# Implementation Plan: home-share-flag

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-30

## Approach

- Add hidden `flow.home.share.enabled` to the canonical settings registry, default false; generate the contributed schema.
- Pass the flag in Home's host-side sources and build no share model when disabled. This keeps the existing webview contract stable: a null share model already hides the strip/card.
- Skip Home's share reads and automatic checks while disabled; on a live transition to enabled, refresh the Home snapshot and start its remote check.
- Do not gate or modify explicit share command handlers.

## Architecture and contracts

- Configuration remains centralized in `SETTINGS_REGISTRY` and `getExtensionConfig()`; no new persistence mechanism.
- The Home host continues to send its existing typed `HOME_SNAPSHOT`; no message or shared payload changes.
- Webview rendering remains unchanged and naturally omits sharing when the host snapshot has no share model.
- No shared contracts, security boundaries, or visual components are changed.

## Files and layers

- Config: `src/config/settingsRegistry.ts`, `src/config/extensionConfig.ts`, generated `package.json`.
- Host Home: `src/features/home/homeSources.ts`, `homeSnapshot.ts`, `flowHomeView.ts`, and `flowHome.ts`.
- Tests: registry/config Jest tests; Home snapshot, sources/badge and provider Jest tests; Flow Home real VS Code E2E.
- Spec artifacts: this directory.

## Risks and out of scope

- Hidden settings are manually configured by testers; the setting is intentionally not exposed in the Flow Settings webview.
- Explicit share commands remain available, including commands already registered for workflows outside the card.
- No redesign or replacement UI; browser fixtures that explicitly supply a Share model continue testing the enabled rendering path.
