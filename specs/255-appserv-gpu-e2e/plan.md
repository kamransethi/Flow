# Implementation Plan: appserv-gpu-e2e

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-30

## Approach

- Extract GPU mode/args selection into a pure helper (`gpuArgs.ts`) so it is unit-testable without launching Electron; `launch.ts` supplies platform, FLOW_E2E_GPU and render-node accessibility (fs.accessSync R_OK|W_OK on /dev/dri/renderD*).

## Architecture and contracts

- Test harness only. No product code, message contracts or settings. Env contract: FLOW_E2E_GPU=hardware|swiftshader|off (auto default).

## Files and layers

- `src/__tests__/e2e/helpers/gpuArgs.ts` + `gpuArgs.test.ts` (Jest), `launch.ts` wiring (E2E), `harness/docs/TESTING.md` (docs lint).

## Risks and out of scope

- Hardware rasterisation differs slightly from SwiftShader/Mac: record renderer string with goldens. GPU hang risk on shared NAS iGPU: one-canvas trial first (done), SwiftShader override retained. No Vulkan/Xorg/Wayland work.
