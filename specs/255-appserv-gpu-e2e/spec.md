# Feature Specification: appserv-gpu-e2e

**Spec**: `255-appserv-gpu-e2e`
**Mockup**: `(manual)`
**Created**: 2026-12-30
**Status**: Implemented (2026-12-29)
**Workflow**: spec-kit
**Surfaces**: none (internal test harness, no product UI)
**Default state**: Linux E2E uses hardware GPU when a DRM render node is accessible; SwiftShader otherwise
**Visual evidence**: specs/255-appserv-gpu-e2e/evidence/canvas-hardware-egl.png (viewed; SwiftShader comparison in evidence.md)
**Distinct from**: spec 254 SwiftShader-only Linux E2E by preferring real GPU rendering with SwiftShader retained as fallback

## Understanding

- **Goal**: Run APPSERV Electron visual/E2E tests on its real Intel UHD 630 GPU instead of CPU SwiftShader, keeping SwiftShader as deterministic fallback.
- **Scope**: `src/__tests__/e2e/helpers/launch.ts` GPU arg selection, a pure helper + unit tests, TESTING.md docs.
- **Assumptions / exclusions**: No product code, no package installs (Mesa EGL already present), no Vulkan (not needed — EGL verified), launch held.
- **Confirmed paraphrase**: Owner asked to set up APPSERV GPU testing after research showed ANGLE gl-egl should work with no install.

## Approaches considered

- **Option 1**: Xvfb + ANGLE gl-egl (no install; Mesa EGL/GBM/Iris present). Verified live 2026-12-29.
- **Option 2**: Xvfb + ANGLE Vulkan after installing mesa-vulkan-drivers. Unneeded once Option 1 verified.
- **Chosen**: Option 1, hardware-default with SwiftShader fallback and FLOW_E2E_GPU override.

## Problem

Linux E2E forced SwiftShader (spec 254) even on APPSERV, whose UHD 630 render node is accessible: WebGL canvas work burned CPU (~31.4s vs ~13.0s measured) and screenshots were software-rasterised.

## User scenarios

- As the test lane on APPSERV, I launch VS Code E2E under Xvfb and WebGL renders on the UHD 630, proven by renderer string.
- As a headless lane without a GPU, E2E still renders the canvas via SwiftShader.
- As a developer, I can force a mode with FLOW_E2E_GPU for comparison/debugging.

## Requirements

- **FR-001**: On Linux with an accessible /dev/dri/renderD* node, E2E launch passes ANGLE gl-egl hardware args.
- **FR-002**: On Linux without one, E2E launch passes the spec-254 SwiftShader args.
- **FR-003**: FLOW_E2E_GPU=hardware|swiftshader|off overrides; unknown values behave as auto; non-Linux gets no GPU args.
- **FR-004**: TESTING.md documents the modes, override, render-node permission and renderer-string recording.

## Clarifications

- None.

## Acceptance criteria

- **AC-001** (Journey, FR-001): APPSERV OFK canvas probe reports renderer ANGLE (Intel, Mesa Intel(R) UHD Graphics 630 (CFL GT2), OpenGL ES 3.2), canvas draws, no WebGL fallback; screenshot viewed.
- **AC-002** (FR-002): Unit tests pin SwiftShader fallback; SwiftShader probe screenshot matches hardware visually.
- **AC-003** (FR-003): Unit tests pin overrides, unknown-as-auto and non-Linux behaviour.
- **AC-004** (FR-004): TESTING.md section present; docs lint passes in gate.

## Out of scope

- Vulkan/ANV install, Xorg/Wayland display stacks, DK render-group change, product GPU settings, publishing.

## Testing

- Jest unit tests for the pure mode/args helper; live APPSERV Electron probe (hardware + SwiftShader) with screenshots; one E2E spec through launchVSCode under Xvfb; full gate on merged tree at finish.

## Files

- `src/__tests__/e2e/helpers/gpuArgs.ts`, `gpuArgs.test.ts`, `launch.ts`; `harness/docs/TESTING.md`; this spec folder.
