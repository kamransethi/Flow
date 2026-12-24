/** Spec 143 AC1: the `labels` view setting (Hover | Zoom | Always). */
import {
  defaultGraphSettings,
  normalizeGraphSettings,
} from "../../../webview/graph-panel/graphSettings";

describe("GraphViewSettings.labels", () => {
  it("defaults to zoom", () => {
    expect(defaultGraphSettings().labels).toBe("zoom");
  });

  it.each(["hover", "zoom", "always"] as const)("keeps a stored %s", (mode) => {
    const next = normalizeGraphSettings({
      ...defaultGraphSettings(),
      labels: mode,
    });
    expect(next.labels).toBe(mode);
  });

  it.each([undefined, null, "", "ALWAYS", "never", 3, {}, ["hover"]])(
    "normalises %p to zoom",
    (bad) => {
      const next = normalizeGraphSettings({
        ...defaultGraphSettings(),
        labels: bad,
      });
      expect(next.labels).toBe("zoom");
    },
  );

  it("an older stored blob without labels gets zoom, other fields intact", () => {
    const old: Record<string, unknown> = {
      ...defaultGraphSettings(),
      viewMode: "3d",
    };
    delete old.labels;
    const next = normalizeGraphSettings(old);
    expect(next.labels).toBe("zoom");
    expect(next.viewMode).toBe("3d");
  });

  it("garbage input still yields the default labels", () => {
    expect(normalizeGraphSettings(null).labels).toBe("zoom");
    expect(normalizeGraphSettings("x").labels).toBe("zoom");
  });
});
