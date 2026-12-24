import { pages } from "../../../webview/settings/settingsPageDefs";
import {
  MORE_SETTINGS,
  MORE_SETTINGS_TITLE,
  keysWithAHome,
  moreSettingsForPage,
} from "../../../webview/settings/moreSettings";
import {
  buildSettingsSearchIndex,
  groupResultsByPage,
  pageForSettingKey,
  searchSettings,
  splitByMarks,
  tokenizeQuery,
} from "../../../webview/settings/settingsSearch";
import { SETTINGS_REGISTRY } from "../../../config/settingsRegistry";
import type { PageDef } from "../../../webview/settings/settingsPageTypes";

const index = buildSettingsSearchIndex(pages);

function keysOf(query: string): string[] {
  return searchSettings(index, query).map((r) => r.entry.key);
}

describe("settings search index", () => {
  it("has one entry per page", () => {
    const pageEntries = index.filter((e) => e.kind === "page");
    expect(pageEntries.map((e) => e.pageId)).toEqual(pages.map((p) => p.id));
  });

  it("includes native-only settings, flagged and filed under More settings", () => {
    const entry = index.find((e) => e.key === "presentationFontSize");
    expect(entry?.native).toBe(true);
    expect(entry?.section.startsWith(`${MORE_SETTINGS_TITLE} /`)).toBe(true);
  });

  it("does not flag settings the panel edits itself", () => {
    expect(index.find((e) => e.key === "chromePath")?.native).toBe(false);
  });
});

describe("searchSettings", () => {
  it("returns nothing for an empty or whitespace query", () => {
    expect(searchSettings(index, "")).toEqual([]);
    expect(searchSettings(index, "   ")).toEqual([]);
  });

  it("returns nothing when no entry matches", () => {
    expect(searchSettings(index, "zzzqqqxxx")).toEqual([]);
  });

  it("is case-insensitive", () => {
    expect(keysOf("CHROME")).toEqual(keysOf("chrome"));
    expect(keysOf("chrome")).toContain("chromePath");
  });

  it("requires every token to match", () => {
    expect(keysOf("chrome path")).toContain("chromePath");
    expect(keysOf("chrome zzzqqq")).toEqual([]);
  });

  it("finds a setting by its full key and by the prefixed key", () => {
    expect(keysOf("indexer.enabled")[0]).toBe("indexer.enabled");
    expect(keysOf("flow.indexer.enabled")[0]).toBe("indexer.enabled");
  });

  it("ranks a label match above a description-only match", () => {
    const results = searchSettings(index, "spell");
    const firstDescriptionOnly = results.findIndex(
      (r) =>
        !r.entry.label.toLowerCase().includes("spell") &&
        r.entry.kind === "setting",
    );
    const lastLabel = results
      .map((r) => r.entry.label.toLowerCase().includes("spell"))
      .lastIndexOf(true);
    if (firstDescriptionOnly >= 0) {
      expect(lastLabel).toBeLessThan(firstDescriptionOnly);
    }
    expect(results.length).toBeGreaterThan(0);
  });

  it("ranks an exact label above a partial one", () => {
    const entries = buildSettingsSearchIndex(
      [
        {
          id: "editor",
          label: "Editor",
          title: "Editor",
          description: "",
          icon: "edit",
          groups: [
            {
              title: "A",
              items: [
                {
                  key: "partial",
                  type: "toggle",
                  label: "Theme picker",
                  description: "",
                  default: false,
                },
                {
                  key: "exact",
                  type: "toggle",
                  label: "Theme",
                  description: "",
                  default: false,
                },
              ],
            },
          ],
        } as PageDef,
      ],
      [],
    );
    expect(searchSettings(entries, "theme")[0].entry.key).toBe("exact");
  });

  it("matches keywords that are not in the label", () => {
    const found = searchSettings(index, "slides").map((r) => r.entry.key);
    expect(found).toContain("presentationFontSize");
  });

  it("finds a page by its name", () => {
    const hit = searchSettings(index, "doctor").find(
      (r) => r.entry.kind === "page",
    );
    expect(hit?.entry.pageId).toBe("doctor");
  });

  it("respects the result limit", () => {
    expect(searchSettings(index, "e", 5).length).toBeLessThanOrEqual(5);
  });

  it("reports highlight ranges for the label", () => {
    const hit = searchSettings(index, "chrome").find(
      (r) => r.entry.key === "chromePath",
    );
    expect(hit).toBeDefined();
    const label = hit!.entry.label;
    const text = hit!.labelMarks
      .map(([a, b]) => label.slice(a, b).toLowerCase())
      .join("");
    expect(text).toContain("chrome");
  });
});

describe("tokenizeQuery", () => {
  it("lowercases, splits on whitespace and strips the key prefix", () => {
    expect(tokenizeQuery("  Foo   flow.bar ")).toEqual(["foo", "bar"]);
  });
});

describe("splitByMarks", () => {
  it("splits text around ranges", () => {
    expect(splitByMarks("Chrome path", [[0, 6]])).toEqual([
      { text: "Chrome", mark: true },
      { text: " path", mark: false },
    ]);
  });

  it("returns the whole text unmarked without ranges", () => {
    expect(splitByMarks("abc", [])).toEqual([{ text: "abc", mark: false }]);
  });

  it("keeps text before, between and after ranges", () => {
    expect(
      splitByMarks("abcdef", [
        [1, 2],
        [4, 5],
      ]).map((s) => s.text),
    ).toEqual(["a", "b", "cd", "e", "f"]);
  });
});

describe("groupResultsByPage", () => {
  it("groups in page order and drops pages without hits", () => {
    const groups = groupResultsByPage(searchSettings(index, "enable"), pages);
    const order = pages.map((p) => p.id);
    const ids = groups.map((g) => g.pageId);
    expect(ids).toEqual(
      [...ids].sort((a, b) => order.indexOf(a) - order.indexOf(b)),
    );
    expect(groups.every((g) => g.results.length > 0)).toBe(true);
  });
});

describe("pageForSettingKey", () => {
  it("resolves a key to its page", () => {
    expect(pageForSettingKey(index, "chromePath")).toBe("export");
    expect(pageForSettingKey(index, "indexer.enabled")).toBe("indexer");
    expect(pageForSettingKey(index, "presentationFontSize")).toBe("editor");
  });

  it("returns undefined for an unknown key", () => {
    expect(pageForSettingKey(index, "nope")).toBeUndefined();
  });
});

describe("every setting is reachable", () => {
  it("each uiVisible registry key is on a page or in the More settings list", () => {
    const home = keysWithAHome(pages);
    const missing = SETTINGS_REGISTRY.filter((e) => e.uiVisible)
      .map((e) => e.key)
      .filter((key) => !home.has(key));
    expect(missing).toEqual([]);
  });

  it("each More settings key is a registry key hosted by a real page", () => {
    const registry = new Set(SETTINGS_REGISTRY.map((e) => e.key));
    const pageIds = new Set(pages.map((p) => p.id));
    for (const item of MORE_SETTINGS) {
      expect(registry.has(item.key)).toBe(true);
      expect(pageIds.has(item.pageId)).toBe(true);
    }
  });

  it("no setting is listed both on a page and under More settings", () => {
    const onPages = new Set(
      pages.flatMap((p) => [
        ...p.groups.flatMap((g) => g.items.map((i) => i.key)),
        ...(p.extraEntries ?? []).map((e) => e.key),
      ]),
    );
    expect(MORE_SETTINGS.filter((m) => onPages.has(m.key))).toEqual([]);
  });

  it("every reachable key is found by searching for its key", () => {
    for (const key of keysWithAHome(pages)) {
      expect(keysOf(key)).toContain(key);
    }
  });

  it("moreSettingsForPage returns only that page's rows", () => {
    expect(
      moreSettingsForPage("indexer").every((m) => m.pageId === "indexer"),
    ).toBe(true);
    expect(moreSettingsForPage("doctor")).toEqual([]);
  });
});
