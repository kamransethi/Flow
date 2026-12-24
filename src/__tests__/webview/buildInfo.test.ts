import {
  formatBuildDate,
  getBuildDate,
  getDependencyVersions,
} from "../../webview/utils/buildInfo";

const globals = globalThis as unknown as { __FLOW_DEPS__?: unknown };

describe("buildInfo", () => {
  it("formats an ISO timestamp as a short UTC date", () => {
    expect(formatBuildDate("2026-03-05T23:59:00.000Z")).toBe("Mar 5, 2026");
  });

  it("returns unknown for missing or invalid input", () => {
    expect(formatBuildDate(undefined)).toBe("unknown");
    expect(formatBuildDate("")).toBe("unknown");
    expect(formatBuildDate("not a date")).toBe("unknown");
  });

  it("does not throw when the build constant is not defined", () => {
    expect(getBuildDate()).toBe("unknown");
  });

  it("reports unknown dependency versions when nothing was injected", () => {
    expect(getDependencyVersions()).toEqual([
      { name: "TipTap", version: "unknown" },
      { name: "Mermaid", version: "unknown" },
      { name: "highlight.js", version: "unknown" },
      { name: "lowlight", version: "unknown" },
    ]);
  });

  it("reads the versions injected at build time", () => {
    globals.__FLOW_DEPS__ = {
      "@tiptap/core": "3.31.4",
      mermaid: "12.2.0",
      "highlight.js": "11.12.0",
      lowlight: "3.3.0",
    };
    try {
      expect(getDependencyVersions().map((d) => d.version)).toEqual([
        "3.31.4",
        "12.2.0",
        "11.12.0",
        "3.3.0",
      ]);
    } finally {
      delete globals.__FLOW_DEPS__;
    }
  });
});
