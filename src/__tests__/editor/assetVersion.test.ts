import { webviewAssetVersion } from "../../editor/assetVersion";

describe("webviewAssetVersion (spec 235 P0)", () => {
  it("is stable for the same extension version and build date", () => {
    const a = webviewAssetVersion("1.2.3", "2026-12-28T20:00:00.000Z");
    const b = webviewAssetVersion("1.2.3", "2026-12-28T20:00:00.000Z");
    expect(a).toBe(b);
    expect(a).toBe(encodeURIComponent("1.2.3-2026-12-28T20:00:00.000Z"));
  });

  it("changes when the version or build date changes", () => {
    const base = webviewAssetVersion("1.2.3", "2026-12-28T20:00:00.000Z");
    expect(webviewAssetVersion("1.2.4", "2026-12-28T20:00:00.000Z")).not.toBe(
      base,
    );
    expect(webviewAssetVersion("1.2.3", "2026-12-29T00:00:00.000Z")).not.toBe(
      base,
    );
  });

  it("has a stable fallback without a version or build date", () => {
    expect(webviewAssetVersion()).toBe(webviewAssetVersion());
  });
});
