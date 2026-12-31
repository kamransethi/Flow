import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";
import { MessageType } from "../../shared/messageTypes";
import {
  OPEN_SKILLS_LIBRARY_COMMAND,
  createSkillsLibraryController,
  registerSkillsLibrary,
  type SkillsControllerDeps,
} from "../../features/skillsLibraryPanel";
import {
  DEFAULT_SAVED_SKILL_FILTERS,
  sanitizeSavedSkillFilters,
} from "../../shared/skillsLibraryFilters";
import type { CatalogSkill } from "../../shared/skillsLibrary";
import type { InstallerEnv } from "../../services/skillInstaller";

const mockConfig = { skillsMarketplaceEnabled: false };
jest.mock("../../config/extensionConfig", () => {
  const actual = jest.requireActual("../../config/extensionConfig");
  return {
    ...actual,
    getExtensionConfig: () => ({
      ...actual.getExtensionConfig(),
      skillsMarketplaceEnabled: mockConfig.skillsMarketplaceEnabled,
    }),
  };
});

const skill = (over: Partial<CatalogSkill> = {}): CatalogSkill => ({
  id: "hub/tracker",
  sourceId: "hub",
  sourceLabel: "AI Hub",
  name: "tracker",
  description: "Tracker CLI",
  category: "Development",
  rawCategory: "Development",
  lifecycle: "production",
  risk: "medium",
  audience: "Technical",
  owner: "user:a.b",
  tags: [],
  version: "1.2.0",
  trust: "none",
  needsHarness: false,
  alwaysOn: false,
  userInvokedOnly: false,
  requiresCli: null,
  triggers: [],
  reviews: [],
  allowedTools: null,
  fileCount: 1,
  sizeBytes: 10,
  folderUrl: "https://x",
  ...over,
});

let root: string;
let env: InstallerEnv;
let posted: Array<{ type: string; payload: unknown }>;
let deps: SkillsControllerDeps;
let fetchedAt: number | null;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "skills-panel-"));
  fs.mkdirSync(path.join(root, "repo"));
  fs.mkdirSync(path.join(root, "home", ".config", "opencode"), {
    recursive: true,
  });
  env = {
    homeDir: path.join(root, "home"),
    workspaceFolders: [
      { uri: "file:///repo", name: "repo", fsPath: path.join(root, "repo") },
    ],
    skillFoldersSetting: ".opencode/skills",
  };
  posted = [];
  fetchedAt = null;
  const skills = [skill()];
  deps = {
    catalog: {
      refresh: jest.fn(async () => {
        fetchedAt = 5;
        return { status: "ready" as const, message: null };
      }),
      skills: () => skills,
      sources: () => [
        {
          id: "hub",
          label: "AI Hub",
          status: "ok" as const,
          count: 1,
          repoUrl: "https://x",
          host: "github.com",
          origin: "built-in" as const,
          removable: false,
        },
      ],
      fetchedAt: () => fetchedAt,
      probeSource: jest.fn(async () => ({
        ok: true as const,
        branch: "main",
        skillCount: 9,
      })),
      findSkill: (id: string) => skills.find((s) => s.id === id),
      origin: (id: string) =>
        id === "hub/tracker"
          ? { repo: "o/lib", path: "skills/tracker", branch: "main" }
          : undefined,
      getDetail: jest.fn(async (id: string) => ({
        skillId: id,
        body: "# tracker",
        files: [],
        versions: [],
        defaultRef: "main",
      })),
      versionsFor: jest.fn(async () => [
        { version: "1.2.0", ref: "tracker@v1.2.0" },
      ]),
      fetchFiles: jest.fn(
        async (
          _id: string,
          _ref: string,
          onProgress?: (d: number, t: number) => void,
        ) => {
          onProgress?.(1, 1);
          return {
            files: [{ path: "SKILL.md", content: Buffer.from("# tracker") }],
            commit: "c1",
          };
        },
      ),
    },
    env: () => env,
    post: (type, payload) => posted.push({ type, payload }),
    openExternal: jest.fn(),
    showOutput: jest.fn(),
    notify: jest.fn(),
    log: jest.fn(),
    now: () => 10,
  };
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const last = (type: string) =>
  [...posted].reverse().find((p) => p.type === type)?.payload as Record<
    string,
    unknown
  >;

describe("skills library controller", () => {
  it("posts a loading snapshot, refreshes, then posts the catalog", async () => {
    const c = createSkillsLibraryController(deps);
    await c.handle({ type: MessageType.SKILLS_READY });
    const snapshots = posted
      .filter((p) => p.type === MessageType.SKILLS_SNAPSHOT)
      .map((p) => p.payload as Record<string, unknown>);
    expect(snapshots[0]).toMatchObject({ status: "loading", refreshing: true });
    expect(snapshots[snapshots.length - 1]).toMatchObject({
      status: "ready",
      refreshing: false,
      fetchedAt: 5,
    });
    expect((snapshots[snapshots.length - 1].skills as unknown[]).length).toBe(
      1,
    );
    expect(snapshots[snapshots.length - 1].workspaceTargets).toEqual([
      {
        uri: "file:///repo",
        name: "repo",
        skillFolder: ".opencode/skills",
        harnessPresent: false,
      },
    ]);
  });

  it("stores sanitised filters from the webview and returns them on the next snapshot", async () => {
    let stored: unknown = { ...DEFAULT_SAVED_SKILL_FILTERS, risk: "low" };
    deps.filterStore = {
      get: () => sanitizeSavedSkillFilters(stored),
      set: async (f) => {
        stored = sanitizeSavedSkillFilters(f);
      },
    };
    const c = createSkillsLibraryController(deps);
    await c.handle({ type: MessageType.SKILLS_READY });
    expect(last(MessageType.SKILLS_SNAPSHOT).savedFilters).toMatchObject({
      risk: "low",
    });
    await c.handle({
      type: MessageType.SKILLS_SET_FILTERS,
      filters: { source: "hub", category: "Testing" },
    });
    expect(stored).toEqual({
      ...DEFAULT_SAVED_SKILL_FILTERS,
      source: "hub",
      category: "Testing",
    });
    await c.handle({ type: MessageType.SKILLS_REFRESH });
    expect(last(MessageType.SKILLS_SNAPSHOT).savedFilters).toMatchObject({
      source: "hub",
    });
  });

  it("adds a skill to the workspace, writes provenance and reports success", async () => {
    const c = createSkillsLibraryController(deps);
    await c.handle({
      type: MessageType.SKILLS_ADD,
      requestId: "r1",
      skillId: "hub/tracker",
      ref: "tracker@v1.2.0",
      target: { kind: "workspace", workspaceUri: "file:///repo" },
      replace: false,
    });
    expect(last(MessageType.SKILLS_OP_RESULT)).toMatchObject({
      requestId: "r1",
      ok: true,
    });
    expect(last(MessageType.SKILLS_PROGRESS)).toEqual({
      requestId: "r1",
      done: 1,
      total: 1,
    });
    const prov = JSON.parse(
      fs.readFileSync(
        path.join(
          root,
          "repo",
          ".opencode",
          "skills",
          "tracker",
          ".flow-source.json",
        ),
        "utf8",
      ),
    );
    expect(prov).toMatchObject({
      skillId: "hub/tracker",
      repo: "o/lib",
      path: "skills/tracker",
      ref: "tracker@v1.2.0",
      version: "1.2.0",
      commit: "c1",
    });
    expect(deps.notify).toHaveBeenCalledWith(
      expect.stringMatching(/Added tracker to \.opencode\/skills\..*new chat/),
    );
    const snap = last(MessageType.SKILLS_SNAPSHOT);
    expect(
      (snap.installed as Array<{ name: string; managedBy: string }>)[0],
    ).toMatchObject({ name: "tracker", managedBy: "flow" });
  });

  it("returns conflicts for a folder Flow didn't add", async () => {
    fs.mkdirSync(path.join(root, "repo", ".opencode", "skills", "tracker"), {
      recursive: true,
    });
    const c = createSkillsLibraryController(deps);
    await c.handle({
      type: MessageType.SKILLS_ADD,
      requestId: "r2",
      skillId: "hub/tracker",
      ref: "main",
      target: { kind: "workspace", workspaceUri: "file:///repo" },
      replace: false,
    });
    expect(last(MessageType.SKILLS_OP_RESULT)).toMatchObject({
      requestId: "r2",
      ok: false,
      conflicts: [".opencode/skills/tracker"],
    });
  });

  it("refuses unknown versions, unknown skills and malformed payloads", async () => {
    const c = createSkillsLibraryController(deps);
    await c.handle({
      type: MessageType.SKILLS_ADD,
      requestId: "r3",
      skillId: "hub/tracker",
      ref: "evil@main",
      target: { kind: "global", folderIds: ["opencode"] },
      replace: false,
    });
    expect(last(MessageType.SKILLS_OP_RESULT)).toMatchObject({
      requestId: "r3",
      ok: false,
    });
    await c.handle({
      type: MessageType.SKILLS_ADD,
      requestId: "r4",
      skillId: "hub/nope",
      ref: "main",
      target: { kind: "global", folderIds: ["opencode"] },
      replace: false,
    });
    expect(last(MessageType.SKILLS_OP_RESULT)).toMatchObject({
      requestId: "r4",
      ok: false,
    });
    await c.handle({ type: MessageType.SKILLS_ADD, nonsense: true });
    await c.handle({ type: "unknownType" });
    expect(deps.catalog.fetchFiles).not.toHaveBeenCalled();
  });

  it("updates and removes a Flow-added skill, and flags available updates", async () => {
    const c = createSkillsLibraryController(deps);
    await c.handle({
      type: MessageType.SKILLS_ADD,
      requestId: "a",
      skillId: "hub/tracker",
      ref: "main",
      target: { kind: "global", folderIds: ["opencode"] },
      replace: false,
    });
    const dir = path.join(
      root,
      "home",
      ".config",
      "opencode",
      "skills",
      "tracker",
    );
    const prov = JSON.parse(
      fs.readFileSync(path.join(dir, ".flow-source.json"), "utf8"),
    );
    fs.writeFileSync(
      path.join(dir, ".flow-source.json"),
      JSON.stringify({ ...prov, version: "1.0.0" }),
    );
    await c.handle({ type: MessageType.SKILLS_REFRESH });
    const installed = last(MessageType.SKILLS_SNAPSHOT).installed as Array<{
      id: string;
      updateAvailable: string | null;
    }>;
    expect(installed[0].updateAvailable).toBe("1.2.0");

    await c.handle({
      type: MessageType.SKILLS_UPDATE,
      requestId: "u",
      installedId: dir,
    });
    expect(last(MessageType.SKILLS_OP_RESULT)).toMatchObject({
      requestId: "u",
      ok: true,
    });
    expect(
      JSON.parse(fs.readFileSync(path.join(dir, ".flow-source.json"), "utf8"))
        .version,
    ).toBe("1.2.0");

    await c.handle({
      type: MessageType.SKILLS_REMOVE,
      requestId: "x",
      installedId: dir,
    });
    expect(last(MessageType.SKILLS_OP_RESULT)).toMatchObject({
      requestId: "x",
      ok: true,
    });
    expect(fs.existsSync(dir)).toBe(false);
  });

  it("opens only https links and shows output when asked", async () => {
    const c = createSkillsLibraryController(deps);
    for (const url of [
      "javascript:alert(1)",
      "http://example.com",
      "mailto:someone@example.com",
    ]) {
      await c.handle({ type: MessageType.SKILLS_OPEN_URL, url });
    }
    await c.handle({
      type: MessageType.SKILLS_OPEN_URL,
      url: "https://github.com/LinklyAI/best-skills",
    });
    await c.handle({
      type: MessageType.SKILLS_OPEN_URL,
      url: "HTTPS://EXAMPLE.COM/upper",
    });
    expect(deps.openExternal).toHaveBeenCalledTimes(2);
    await c.handle({ type: MessageType.SKILLS_SHOW_OUTPUT });
    expect(deps.showOutput).toHaveBeenCalled();
  });

  it("answers a detail request", async () => {
    const c = createSkillsLibraryController(deps);
    await c.handle({
      type: MessageType.SKILLS_DETAIL_REQUEST,
      skillId: "hub/tracker",
    });
    expect(last(MessageType.SKILLS_DETAIL)).toMatchObject({
      skillId: "hub/tracker",
      body: "# tracker",
    });
  });
});

describe("registerSkillsLibrary", () => {
  const context = () =>
    ({
      subscriptions: [] as unknown[],
      extensionUri: vscode.Uri.file("/ext"),
      globalStorageUri: vscode.Uri.file(
        path.join(os.tmpdir(), "skills-panel-storage"),
      ),
    }) as unknown as vscode.ExtensionContext;

  afterEach(() => {
    mockConfig.skillsMarketplaceEnabled = false;
  });

  it("registers the command, which opens one panel and focuses it again", () => {
    mockConfig.skillsMarketplaceEnabled = true;
    registerSkillsLibrary(context());
    const register = vscode.commands.registerCommand as jest.Mock;
    const call = register.mock.calls.find(
      (c: unknown[]) => c[0] === OPEN_SKILLS_LIBRARY_COMMAND,
    );
    expect(call).toBeDefined();
    const create = vscode.window.createWebviewPanel as jest.Mock;
    create.mockClear();
    call[1]();
    call[1]();
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][3]).toMatchObject({
      retainContextWhenHidden: false,
    });
    const panel = create.mock.results[0].value;
    expect(panel.reveal).toHaveBeenCalled();
    expect(panel.webview.html).toContain("skills-panel.js");
    expect(panel.webview.html).toContain("FLOW_SKILLS_INIT");
  });

  it("keeps the panel closed while the marketplace flag is off, then opens when it turns on", () => {
    registerSkillsLibrary(context());
    const register = vscode.commands.registerCommand as jest.Mock;
    const call = register.mock.calls.find(
      (c: unknown[]) => c[0] === OPEN_SKILLS_LIBRARY_COMMAND,
    );
    expect(call).toBeDefined();
    const create = vscode.window.createWebviewPanel as jest.Mock;
    create.mockClear();

    call[1]();
    expect(create).not.toHaveBeenCalled();

    mockConfig.skillsMarketplaceEnabled = true;
    call[1]();
    expect(create).toHaveBeenCalledTimes(1);
  });
});

describe("custom skill sources", () => {
  const SPEC = "ghe.example.com/team/skills";
  const opResult = () => last(MessageType.SKILLS_OP_RESULT);
  let store: {
    list: jest.Mock;
    add: jest.Mock;
    remove: jest.Mock;
  };
  beforeEach(() => {
    store = {
      list: jest.fn(() => []),
      add: jest.fn(async () => undefined),
      remove: jest.fn(async () => true),
    };
    deps.sourceStore = store;
    deps.confirm = jest.fn(async () => true);
  });
  const add = (spec: unknown, scope: unknown = "user") =>
    createSkillsLibraryController(deps).handle({
      type: MessageType.SKILLS_ADD_SOURCE,
      requestId: "r1",
      spec,
      scope,
    });

  it("rejects an invalid spec or scope without probing or writing", async () => {
    await add("not a repo!");
    expect(opResult()).toMatchObject({ ok: false });
    await add(SPEC, "everyone");
    expect(opResult()).toMatchObject({
      ok: false,
      message: "That request wasn't valid.",
    });
    expect(deps.catalog.probeSource).not.toHaveBeenCalled();
    expect(store.add).not.toHaveBeenCalled();
  });

  it("rejects a source that is already listed", async () => {
    store.list.mockReturnValue([
      {
        id: "x",
        label: "Best Skills",
        host: "ghe.example.com",
        owner: "team",
        repo: "skills",
        skillsPath: "skills",
      },
    ]);
    await add(SPEC);
    expect(opResult()).toMatchObject({
      ok: false,
      message: "This source is already listed as Best Skills.",
    });
    expect(store.add).not.toHaveBeenCalled();
  });

  it("reports the probe message and writes nothing when the probe fails", async () => {
    (deps.catalog.probeSource as jest.Mock).mockResolvedValue({
      ok: false,
      reason: "no-access",
      message:
        "Can't find team/skills on ghe.example.com, or you don't have access.",
    });
    await add(SPEC);
    expect(opResult()).toEqual({
      requestId: "r1",
      ok: false,
      message:
        "Can't find team/skills on ghe.example.com, or you don't have access.",
    });
    expect(store.add).not.toHaveBeenCalled();
  });

  it("writes the chosen level, refreshes and selects the new source", async () => {
    await add(`${SPEC}#dev`, "workspace");
    expect(store.add).toHaveBeenCalledWith(`${SPEC}#dev`, "workspace");
    expect(deps.catalog.refresh).toHaveBeenCalled();
    expect(deps.notify).toHaveBeenCalledWith("Added team/skills: 9 skills");
    expect(opResult()).toMatchObject({
      ok: true,
      sourceId: "custom:ghe.example.com/team/skills/skills",
    });
  });

  it("removes a removable source after confirmation", async () => {
    deps.catalog.sources = () => [
      {
        id: "custom:a/b/c/skills",
        label: "b/c",
        status: "ok",
        count: 1,
        repoUrl: "https://a/b/c",
        host: "a",
        origin: "user",
        removable: true,
      },
    ];
    const remove = (sourceId: string) =>
      createSkillsLibraryController(deps).handle({
        type: MessageType.SKILLS_REMOVE_SOURCE,
        requestId: "r2",
        sourceId,
      });
    await remove("hub");
    await remove("custom:other/x/y/skills");
    expect(store.remove).not.toHaveBeenCalled();
    (deps.confirm as jest.Mock).mockResolvedValueOnce(false);
    await remove("custom:a/b/c/skills");
    expect(store.remove).not.toHaveBeenCalled();
    await remove("custom:a/b/c/skills");
    expect(store.remove).toHaveBeenCalledWith("custom:a/b/c/skills");
    expect(deps.confirm).toHaveBeenCalledWith(
      "Remove b/c from your skill sources? Installed skills stay installed.",
      "Remove",
    );
    expect(opResult()).toMatchObject({ ok: true });
  });

  it("asks the webview to open the dialog", () => {
    createSkillsLibraryController(deps).openAddSource();
    expect(posted.at(-1)?.type).toBe(MessageType.SKILLS_OPEN_ADD_SOURCE);
  });
});
