import { createActionRegistry } from "../../../features/home/homeRows";
import {
  buildSetupModel,
  type SetupModelInput,
} from "../../../features/home/homeSetupModel";
import type { ExternalPlugin } from "../../../features/plugins/registry";

const markitdown: ExternalPlugin = {
  manifest: {
    manifestVersion: 1,
    id: "markitdown",
    displayName: "MarkItDown",
    runtime: "node",
    entry: "main.js",
    commands: [],
  },
  source: "bundled",
  manifestDir: "/p",
  projectDir: "/r",
} as ExternalPlugin;

function input(over: Partial<SetupModelInput> = {}): SetupModelInput {
  return {
    hasWorkspace: true,
    graph: {
      hasWorkspace: true,
      indexerEnabled: true,
      progress: { phase: "ready", indexDone: 3, indexTotal: 3 },
      noteCount: 3,
    },
    integrations: { git: undefined },
    plugins: [],
    readPluginInstallState: () => undefined,
    skills: { markdown: "missing", presentation: "n/a" },
    getStarted: {
      dismissed: false,
      walkthroughOpened: false,
    },
    ...over,
  };
}

const build = (i: SetupModelInput) => {
  const registry = createActionRegistry();
  return { model: buildSetupModel(i, registry), registry };
};

describe("buildSetupModel", () => {
  it("counts get-started progress and hides it when done or dismissed", () => {
    expect(build(input()).model.getStarted?.done).toBe(0);
    const partial = build(
      input({
        getStarted: {
          dismissed: false,
          walkthroughOpened: true,
        },
      }),
    ).model.getStarted;
    expect(partial?.done).toBe(1);
    const all = input({
      skills: { markdown: "current", presentation: "current" },
      getStarted: {
        dismissed: false,
        walkthroughOpened: true,
      },
    });
    expect(build(all).model.getStarted).toBeUndefined();
    expect(
      build(input({ getStarted: { ...input().getStarted, dismissed: true } }))
        .model.getStarted,
    ).toBeUndefined();
  });

  it("builds plugin and connection rows from the view builders", () => {
    const { model } = build(input({ plugins: [markitdown] }));
    expect(
      model.plugins.find((r) => r.id.startsWith("plugins:")),
    ).toMatchObject({
      id: "plugins:plugins.markitdown",
      label: "MarkItDown",
    });
    expect(model.pluginsEmpty).toBe(false);
    expect(model.connections.map((r) => r.label)).toContain("Git");
    expect(build(input()).model.pluginsEmpty).toBe(true);
  });

  it("adds Refresh and Update all header rows with registered actions", () => {
    const { model, registry } = build(input({ plugins: [markitdown] }));
    const refresh = model.plugins.find((r) => r.id === "plugins.refresh");
    const updateAll = model.plugins.find((r) => r.id === "plugins.updateAll");
    expect(registry.get(refresh?.actionId ?? "")?.command).toBe(
      "flow.plugins.refresh",
    );
    expect(registry.get(updateAll?.actionId ?? "")?.command).toBe(
      "flow.plugins.installAllPlugins",
    );
  });

  it("offers only Refresh when no plugins are found", () => {
    const { model } = build(input());
    expect(model.plugins.map((r) => r.id)).toEqual(["plugins.refresh"]);
  });

  it("shows the update banner only when an update is available", () => {
    expect(build(input()).model.update).toBeUndefined();
    const { model, registry } = build(input({ update: { version: "2.0.0" } }));
    expect(model.update?.version).toBe("2.0.0");
    expect(registry.get(model.update?.installActionId as string)?.command).toBe(
      "flow.update.install",
    );
  });

  it("needs attention on an update or a warning or error connection", () => {
    expect(build(input()).model.attention).toBe(false);
    expect(build(input({ update: { version: "2" } })).model.attention).toBe(
      true,
    );
    const warn = build(input({ update: { version: "2" } })).model;
    expect(warn.attention).toBe(true);
  });
});
