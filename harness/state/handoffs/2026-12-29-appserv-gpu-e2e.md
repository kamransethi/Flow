# APPSERV GPU E2E (spec 255)

- Linux E2E now prefers hardware ANGLE/EGL when a DRM render node is accessible, SwiftShader fallback otherwise; FLOW_E2E_GPU=hardware|swiftshader|off overrides.
- Verified APPSERV UHD 630: WebGL renderer ANGLE (Intel, Mesa Intel(R) UHD Graphics 630 (CFL GT2), OpenGL ES 3.2), OFK canvas screenshot identical to SwiftShader, CPU ~13.0s vs ~31.4s. No installs; Vulkan not needed.
- Gate green on branch (build, lint:all, Jest, Playwright smoke, E2E smoke under Xvfb); first gate run had 2 Jest timeout flakes that passed alone and on rerun.
- Residuals: record renderer string with goldens; non-root lanes need render group; launch held, no publish.
