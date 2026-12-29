import {
  createSettingsSaver,
  defaultGraphSettings,
  GRAPH_SETTING_RANGES,
  MAX_GRAPH_GROUPS,
  nextGroupColorIndex,
  normalizeGraphSettings,
} from "../../../webview/graph-panel/graphSettings";
import type { GraphViewSettings } from "../../../shared/messageTypes";

describe("defaultGraphSettings", () => {
  it("starts with the sheet closed so the canvas is uncovered (P-05)", () => {
    const d = defaultGraphSettings();
    expect(d.sheetOpen).toBe(false);
    expect(d.advancedOpen).toBe(false);
    expect(d.viewMode).toBe("2d");
    expect(d.colorBy).toBe("type");
    // Spec 130: missing notes (incl. broken links) are shown by default.
    expect(d.show.missingNotes).toBe(true);
    expect("brokenLinks" in d.show).toBe(false);
    // Spec 221: reduced motion stays off until the user opts in.
    expect(d.display.reducedMotion).toBe(false);
  });

  it("keeps every default inside its range", () => {
    const d = defaultGraphSettings();
    const values: Record<string, number> = {
      ...d.display,
      ...d.forces,
    } as never;
    const keyFor: Record<string, string> = {
      labelSize: "labelSize",
      labelFade: "labelFade",
      nodeSize: "nodeSize",
      linkWidth: "linkWidth",
      neighborDepth: "neighborDepth",
      localDepth: "localDepth",
      spacing: "spacing",
      repel: "repel",
      linkDistance: "linkDistance",
      damping: "damping",
    };
    for (const [key, rangeKey] of Object.entries(keyFor)) {
      const range =
        GRAPH_SETTING_RANGES[rangeKey as keyof typeof GRAPH_SETTING_RANGES];
      expect(values[key]).toBeGreaterThanOrEqual(range.min);
      expect(values[key]).toBeLessThanOrEqual(range.max);
    }
  });
});

describe("normalizeGraphSettings", () => {
  it("migrates the legacy broken-links toggle into missing notes (spec 130)", () => {
    const legacy = (show: Record<string, boolean>) =>
      normalizeGraphSettings({ show }).show;
    expect(
      legacy({ missingNotes: false, brokenLinks: true }).missingNotes,
    ).toBe(true);
    expect(
      legacy({ missingNotes: false, brokenLinks: false }).missingNotes,
    ).toBe(false);
    expect(legacy({ brokenLinks: false }).missingNotes).toBe(true);
    expect("brokenLinks" in legacy({ brokenLinks: true })).toBe(false);
  });

  it("normalises the persisted Reduced motion toggle (spec 221)", () => {
    expect(
      normalizeGraphSettings({ display: { reducedMotion: true } }).display
        .reducedMotion,
    ).toBe(true);
    expect(
      normalizeGraphSettings({ display: { reducedMotion: false } }).display
        .reducedMotion,
    ).toBe(false);
    for (const bad of ["yes", 1, null, undefined, {}]) {
      expect(
        normalizeGraphSettings({ display: { reducedMotion: bad } }).display
          .reducedMotion,
      ).toBe(false);
    }
  });

  it("defaults the structure to links and keeps a valid stored one (spec 171)", () => {
    expect(defaultGraphSettings().structure).toBe("links");
    expect(normalizeGraphSettings({ structure: "folders" }).structure).toBe(
      "folders",
    );
    expect(normalizeGraphSettings({ structure: "tree" }).structure).toBe(
      "links",
    );
    expect(normalizeGraphSettings({}).structure).toBe("links");
  });

  it("returns the defaults for nothing saved or garbage", () => {
    expect(normalizeGraphSettings(null)).toEqual(defaultGraphSettings());
    expect(normalizeGraphSettings("x")).toEqual(defaultGraphSettings());
    expect(normalizeGraphSettings([1, 2])).toEqual(defaultGraphSettings());
  });

  it("round-trips valid settings unchanged (persistence)", () => {
    const saved: GraphViewSettings = {
      ...defaultGraphSettings(),
      viewMode: "3d",
      sheetOpen: true,
      advancedOpen: true,
      colorBy: "directory",
      show: {
        tags: false,
        attachments: true,
        images: true,
        missingNotes: false,
      },
      groups: [
        {
          id: "g1",
          label: "Path: docs",
          colorIndex: 3,
          enabled: false,
          match: { property: "path", value: "docs" },
        },
      ],
      display: {
        ...defaultGraphSettings().display,
        labelSize: 2.5,
        linkFlow: "off",
        localGraph: true,
        localDepth: 3,
        reducedMotion: true,
      },
      forces: { spacing: 2, repel: 55, linkDistance: 70, damping: 0.25 },
    };
    // workspaceState stores JSON: simulate the host write and read.
    const stored: unknown = JSON.parse(JSON.stringify(saved));
    expect(normalizeGraphSettings(stored)).toEqual(saved);
  });

  it("clamps numbers, rejects bad enums and keeps valid fields", () => {
    const out = normalizeGraphSettings({
      viewMode: "4d",
      colorBy: "rainbow",
      show: { tags: "yes", images: true },
      display: {
        labelSize: 99,
        nodeSize: -4,
        neighborDepth: 2.6,
        linkFlow: "sideways",
        localDepth: Number.NaN,
      },
      forces: { repel: 1000, damping: "fast" },
    });
    const d = defaultGraphSettings();
    expect(out.viewMode).toBe("2d");
    expect(out.colorBy).toBe("type");
    expect(out.show.tags).toBe(d.show.tags);
    expect(out.show.images).toBe(true);
    expect(out.display.labelSize).toBe(GRAPH_SETTING_RANGES.labelSize.max);
    expect(out.display.nodeSize).toBe(GRAPH_SETTING_RANGES.nodeSize.min);
    expect(out.display.neighborDepth).toBe(3);
    expect(out.display.linkFlow).toBe("forward");
    expect(out.display.localDepth).toBe(d.display.localDepth);
    expect(out.forces.repel).toBe(100);
    expect(out.forces.damping).toBe(d.forces.damping);
  });

  it("drops invalid and duplicate groups and caps the list", () => {
    const groups = [
      {
        id: "a",
        label: "A",
        colorIndex: 1.7,
        enabled: true,
        match: { property: "tag", value: "x" },
      },
      {
        id: "a",
        label: "dup",
        colorIndex: 0,
        enabled: true,
        match: { property: "tag", value: "y" },
      },
      { id: "", match: { property: "tag", value: "x" } },
      { id: "b", match: { property: "nope", value: "v" } },
      { id: "c", match: { property: "title", value: "" } },
      "junk",
    ];
    const out = normalizeGraphSettings({ groups });
    expect(out.groups).toEqual([
      {
        id: "a",
        label: "A",
        colorIndex: 1,
        enabled: true,
        match: { property: "tag", value: "x" },
      },
      {
        id: "b",
        label: "path=v",
        colorIndex: 0,
        enabled: true,
        match: { property: "path", value: "v" },
      },
    ]);
    const many = Array.from({ length: MAX_GRAPH_GROUPS + 5 }, (_, i) => ({
      id: `g${i}`,
      match: { property: "path", value: `p${i}` },
    }));
    expect(normalizeGraphSettings({ groups: many }).groups).toHaveLength(
      MAX_GRAPH_GROUPS,
    );
  });
});

describe("nextGroupColorIndex", () => {
  it("picks the first unused palette slot, then cycles", () => {
    const g = (colorIndex: number) => ({
      id: String(colorIndex),
      label: "",
      colorIndex,
      enabled: true,
      match: { property: "path" as const, value: "x" },
    });
    expect(nextGroupColorIndex([], 8)).toBe(0);
    expect(nextGroupColorIndex([g(0), g(1), g(3)], 8)).toBe(2);
    expect(nextGroupColorIndex([g(0), g(1)], 2)).toBe(0);
    expect(nextGroupColorIndex([g(0)], 0)).toBe(0);
  });
});

describe("createSettingsSaver", () => {
  it("writes once after input settles, and flush writes at once", () => {
    jest.useFakeTimers();
    try {
      const save = jest.fn();
      const saver = createSettingsSaver(save, 300);
      const a = { ...defaultGraphSettings(), sheetOpen: true };
      const b = { ...a, viewMode: "3d" as const };
      saver.schedule(a);
      saver.schedule(b);
      jest.advanceTimersByTime(299);
      expect(save).not.toHaveBeenCalled();
      jest.advanceTimersByTime(1);
      expect(save).toHaveBeenCalledTimes(1);
      expect(save).toHaveBeenCalledWith(b);

      saver.schedule(a);
      saver.flush();
      expect(save).toHaveBeenCalledTimes(2);
      saver.flush();
      expect(save).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });
});
