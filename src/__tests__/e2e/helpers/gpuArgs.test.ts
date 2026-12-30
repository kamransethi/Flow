import {
  e2eGpuArgs,
  resolveE2eGpuMode,
  HARDWARE_GPU_ARGS,
  SWIFTSHADER_GPU_ARGS,
} from "./gpuArgs";

describe("resolveE2eGpuMode (spec 255)", () => {
  it("uses hardware EGL on Linux when a render node is accessible", () => {
    expect(resolveE2eGpuMode("linux", undefined, true)).toBe("hardware");
    expect(e2eGpuArgs("hardware")).toEqual(HARDWARE_GPU_ARGS);
  });

  it("falls back to SwiftShader on Linux without a render node", () => {
    expect(resolveE2eGpuMode("linux", undefined, false)).toBe("swiftshader");
    expect(e2eGpuArgs("swiftshader")).toEqual(SWIFTSHADER_GPU_ARGS);
  });

  it("honours FLOW_E2E_GPU overrides", () => {
    expect(resolveE2eGpuMode("linux", "swiftshader", true)).toBe("swiftshader");
    expect(resolveE2eGpuMode("linux", "hardware", false)).toBe("hardware");
    expect(resolveE2eGpuMode("linux", "off", true)).toBe("off");
    expect(e2eGpuArgs("off")).toEqual([]);
  });

  it("treats unknown values as auto and non-Linux as native (off)", () => {
    expect(resolveE2eGpuMode("linux", "banana", true)).toBe("hardware");
    expect(resolveE2eGpuMode("darwin", undefined, true)).toBe("off");
    expect(resolveE2eGpuMode("win32", "hardware", true)).toBe("off");
  });
});
