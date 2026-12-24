import * as os from "os";
import * as path from "path";
import {
  getSkillCatalog,
  notifySkillCatalogChanged,
  onSkillCatalogChange,
  peekSkillCatalog,
  resetSkillCatalogForTests,
  skillSources,
} from "../../services/skillLibraryRuntime";
import { BUILT_IN_SKILL_SOURCES } from "../../services/skillCatalog";
import * as vscode from "vscode";
import * as config from "../../config/extensionConfig";
import {
  hasIgnoredWorkspaceSources,
  removeCustomSkillSource,
} from "../../services/skillLibraryRuntime";

function setSources(
  inspected: { workspaceValue?: unknown; globalValue?: unknown },
  trusted = true,
) {
  jest.spyOn(config, "inspectExtensionConfigValue").mockReturnValue(inspected);
  Object.assign(vscode.workspace, { isTrusted: trusted });
}

const ctx = (dir: string) =>
  ({ globalStorageUri: { fsPath: dir } }) as unknown as vscode.ExtensionContext;

afterEach(() => {
  resetSkillCatalogForTests();
  jest.restoreAllMocks();
});

describe("skillLibraryRuntime", () => {
  it("returns one catalog per session and peek sees it only after creation", () => {
    expect(peekSkillCatalog()).toBeUndefined();
    const a = getSkillCatalog(ctx(os.tmpdir()));
    expect(getSkillCatalog(ctx(path.join(os.tmpdir(), "other")))).toBe(a);
    expect(peekSkillCatalog()).toBe(a);
  });

  it("lists the Best Skills built-in source", () => {
    const ids = skillSources().map((s) => s.id);
    expect(ids.slice(0, BUILT_IN_SKILL_SOURCES.length)).toEqual(
      BUILT_IN_SKILL_SOURCES.map((s) => s.id),
    );
    expect(ids).toContain("best-skills");
  });

  it("fires onSkillCatalogChange", () => {
    const seen = jest.fn();
    const sub = onSkillCatalogChange(seen);
    notifySkillCatalogChanged();
    expect(seen).toHaveBeenCalledTimes(1);
    sub.dispose();
  });

  describe("custom sources", () => {
    const customIds = () =>
      skillSources()
        .filter((x) => x.id.startsWith("custom:"))
        .map((x) => `${x.id}|${x.origin}`);

    afterEach(() => {
      Object.assign(vscode.workspace, { isTrusted: undefined });
    });

    it("merges workspace, then user sources after the built-ins", () => {
      setSources({
        workspaceValue: ["acme/ws"],
        globalValue: ["ghe.example.com/me/mine#dev"],
      });
      const all = skillSources();
      expect(all.slice(0, BUILT_IN_SKILL_SOURCES.length)).toEqual(
        BUILT_IN_SKILL_SOURCES,
      );
      expect(customIds()).toEqual([
        "custom:github.com/acme/ws/skills|workspace",
        "custom:ghe.example.com/me/mine/skills|user",
      ]);
      expect(all.find((x) => x.owner === "me")?.branch).toBe("dev");
    });

    it("keeps the first of duplicates and drops built-in repeats", () => {
      const b = BUILT_IN_SKILL_SOURCES[0];
      setSources({
        workspaceValue: [
          "acme/x",
          `${b.host}/${b.owner}/${b.repo}/${b.skillsPath}`,
        ],
        globalValue: ["ACME/x"],
      });
      expect(customIds()).toEqual([
        "custom:github.com/acme/x/skills|workspace",
      ]);
    });

    it("skips invalid entries without throwing", () => {
      setSources({ globalValue: ["nonsense", 4, "acme/ok"] });
      expect(customIds()).toEqual(["custom:github.com/acme/ok/skills|user"]);
    });

    it("ignores workspace entries in an untrusted workspace", () => {
      setSources(
        { workspaceValue: ["acme/ws"], globalValue: ["acme/me"] },
        false,
      );
      expect(customIds()).toEqual(["custom:github.com/acme/me/skills|user"]);
      expect(hasIgnoredWorkspaceSources()).toBe(true);
    });

    it("reports nothing ignored when trusted or when none defined", () => {
      setSources({ workspaceValue: ["acme/ws"] });
      expect(hasIgnoredWorkspaceSources()).toBe(false);
      setSources({ globalValue: ["acme/me"] }, false);
      expect(hasIgnoredWorkspaceSources()).toBe(false);
    });

    it("removes a source at the level that defines it", async () => {
      setSources({
        workspaceValue: ["acme/ws"],
        globalValue: ["acme/a", "acme/b"],
      });
      const update = jest
        .spyOn(config, "updateExtensionConfigValueAt")
        .mockResolvedValue(undefined);
      expect(
        await removeCustomSkillSource("custom:github.com/acme/b/skills"),
      ).toBe(true);
      expect(update).toHaveBeenCalledWith(
        "skills.sources",
        ["acme/a"],
        "global",
      );
      expect(
        await removeCustomSkillSource("custom:github.com/acme/ws/skills"),
      ).toBe(true);
      expect(update).toHaveBeenLastCalledWith(
        "skills.sources",
        undefined,
        "workspace",
      );
    });

    it("refuses ids it does not own", async () => {
      setSources({ globalValue: ["acme/a"] });
      const update = jest.spyOn(config, "updateExtensionConfigValueAt");
      expect(await removeCustomSkillSource("best-skills")).toBe(false);
      expect(update).not.toHaveBeenCalled();
    });
  });
});
