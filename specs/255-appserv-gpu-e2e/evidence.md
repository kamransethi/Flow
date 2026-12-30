# Evidence — APPSERV GPU Electron trial (2026-12-29 EST)

Machine: APPSERV i7-8700, Intel UHD Graphics 630 (CFL GT2), i915, Mesa EGL/Iris,
/dev/dri/renderD128 present, VS Code 1.151.1 x64, Xvfb 1600x1000, RC 2026.12.2903
clean profile, OFK launch-canvas.openflow.json.

## Hardware EGL (`--use-gl=angle --use-angle=gl-egl --ignore-gpu-blocklist`)

- Main + canvas WebGL renderer: `ANGLE (Intel, Mesa Intel(R) UHD Graphics 630 (CFL GT2), OpenGL ES 3.2)`, vendor `Google Inc. (Intel)`, WebGL 2.0.
- Canvas frame present, full OFK UI text, no WebGL fallback. Screenshot viewed: identical layout to SwiftShader.
- Wall 13.9s (sleep-dominated), process CPU user+sys ~13.0s.

## SwiftShader comparison (`--use-angle=swiftshader --enable-unsafe-swiftshader`)

- Renderer: `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)`.
- Same canvas/text/screenshot. Wall 14.3s, CPU user+sys ~31.4s (~2.4x hardware).

## Notes

- One console error in both modes (401 resource, sign-in related) — pre-existing, mode-independent.
- No installs needed; Vulkan path not required. Screenshots: workspace evidence
  `flow-appserv-gpu-2026-12-29/screenshots/canvas-{egl,swift}.png` (Pepper workspace).
