/**
 * Spec 105 (webview-architecture-consolidation): `settingsPageDefs.ts`'s
 * `pages` array now sources each `SettingDef`'s `default` from
 * `SETTINGS_REGISTRY` instead of hand-duplicating it per page file — this
 * guards against the two drifting apart, as `developerMode` and
 * `indexer.indexedFileTypes` had (see git history for spec 105).
 */
import { pages } from "../../../webview/settings/settingsPageDefs";
import { SETTINGS_REGISTRY } from "../../../config/settingsRegistry";
import { SETTINGS_PANEL_KEYS } from "../../../config/settingsRegistryKeys";

const registryDefaults = new Map(
  SETTINGS_REGISTRY.map((entry) => [entry.key, entry.default]),
);

function allItems() {
  return pages.flatMap((page) => page.groups.flatMap((group) => group.items));
}

describe("settingsPageDefs — SETTINGS_REGISTRY parity", () => {
  it("every SettingDef with a registry-backed key resolves to the registry's default", () => {
    for (const item of allItems()) {
      if (!registryDefaults.has(item.key)) continue;
      expect(item.default).toEqual(registryDefaults.get(item.key));
    }
  });

  // Regression: editorPage.ts previously hardcoded `default: true` for
  // developerMode, while package.json/SETTINGS_REGISTRY declare `false` —
  // the Settings UI showed the toggle in the wrong initial state.
  it("developerMode defaults to false, matching SETTINGS_REGISTRY", () => {
    const item = allItems().find((i) => i.key === "developerMode");
    expect(item?.default).toBe(false);
  });

  // Regression: indexerPage.ts hardcoded a shorter file-types list than the
  // registry/package.json default (missing .drawio.svg and .bpmn).
  it("indexer.indexedFileTypes defaults to the full registry list", () => {
    const item = allItems().find((i) => i.key === "indexer.indexedFileTypes");
    expect(item?.default).toBe(
      registryDefaults.get("indexer.indexedFileTypes"),
    );
  });

  // Spec 120: both agent-Markdown settings are editable from the AI page.
  it("shows the agentMarkdown settings on the AI page with registry defaults", () => {
    const ai = pages.find((p) => p.id === "ai");
    const items = ai?.groups.flatMap((g) => g.items) ?? [];
    const toggle = items.find(
      (i) => i.key === "agentMarkdown.validation.enabled",
    );
    const folders = items.find((i) => i.key === "agentMarkdown.skillFolders");
    expect(toggle?.type).toBe("toggle");
    expect(toggle?.default).toBe(true);
    expect(folders?.type).toBe("text");
    expect(folders?.default).toBe(".opencode/skills");
  });

  // Regression (S-04): the Editor page used "collapseSoftLineBreaks",
  // "spellCheckEnabled" and "spellCheckLanguage" while the registry keys are
  // dotted, so the host silently dropped the writes and the UI showed
  // the wrong state.
  it("every persisted setting key on a page exists in SETTINGS_PANEL_KEYS", () => {
    const panelKeys = new Set<string>(SETTINGS_PANEL_KEYS);
    const nonPersisted = new Set(["action", "readonly", "secret"]);
    const unknown = allItems()
      .filter((i) => !nonPersisted.has(i.type) && !i.key.startsWith("_"))
      .map((i) => i.key)
      .filter((key) => !panelKeys.has(key));
    expect(unknown).toEqual([]);
  });

  it("registers a 'doctor' page", () => {
    expect(pages.some((p) => p.id === "doctor")).toBe(true);
  });
});
