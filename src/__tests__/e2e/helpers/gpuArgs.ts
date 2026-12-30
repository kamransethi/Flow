/**
 * GPU launch args for VS Code E2E on Linux (spec 255).
 *
 * Headless Linux (Xvfb) has no display GPU, but the machine may still have
 * a real DRM render node (APPSERV: Intel UHD 630 via i915/Mesa). ANGLE's
 * EGL backend renders WebGL on that hardware while Xvfb owns the virtual
 * window; measured 2026-12-29 on APPSERV: renderer
 * "ANGLE (Intel, Mesa Intel(R) UHD Graphics 630 (CFL GT2), OpenGL ES 3.2)",
 * canvas identical to SwiftShader at ~2.4x less CPU. Without an accessible
 * render node, SwiftShader keeps the OpenFlowKit canvas rendering instead
 * of its WebGL-off fallback (spec 254).
 *
 * FLOW_E2E_GPU overrides: "hardware" | "swiftshader" | "off" | "auto"
 * (default auto). Non-Linux platforms use their native GPU path: no args.
 */
export type E2eGpuMode = "hardware" | "swiftshader" | "off";

export const HARDWARE_GPU_ARGS = [
  "--use-gl=angle",
  "--use-angle=gl-egl",
  "--ignore-gpu-blocklist",
];

export const SWIFTSHADER_GPU_ARGS = [
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
];

export function resolveE2eGpuMode(
  platform: string,
  envValue: string | undefined,
  renderNodeAccessible: boolean,
): E2eGpuMode {
  if (platform !== "linux") return "off";
  const override = (envValue ?? "").trim().toLowerCase();
  if (
    override === "hardware" ||
    override === "swiftshader" ||
    override === "off"
  ) {
    return override;
  }
  return renderNodeAccessible ? "hardware" : "swiftshader";
}

export function e2eGpuArgs(mode: E2eGpuMode): string[] {
  if (mode === "hardware") return [...HARDWARE_GPU_ARGS];
  if (mode === "swiftshader") return [...SWIFTSHADER_GPU_ARGS];
  return [];
}
