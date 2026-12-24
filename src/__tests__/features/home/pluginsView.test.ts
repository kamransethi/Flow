import { buildPluginNodes } from "../../../features/home/pluginsView";
import type { ExternalPlugin } from "../../../features/plugins/registry";

function plugin(
  id: string,
  runtime: "python" | "node",
  commands: ExternalPlugin["manifest"]["commands"],
  source: ExternalPlugin["source"] = "bundled",
): ExternalPlugin {
  return {
    manifest: {
      manifestVersion: 1,
      id,
      displayName: id === "markitdown" ? "MarkItDown" : id,
      runtime,
      entry: "main.py",
      ...(runtime === "python"
        ? { pythonVersion: "3.12", requirements: "requirements.txt" }
        : {}),
      commands,
    },
    source,
    manifestDir: `/plugins/${id}`,
    projectDir: `/runtime/${id}`,
  };
}

const markitdown = plugin("markitdown", "python", [
  {
    id: "convertFile",
    title: "Convert to Markdown",
    whenExtensions: [".docx", ".pdf"],
  },
  {
    id: "openAsMarkdown",
    title: "Open as Markdown",
    whenExtensions: [".docx"],
  },
]);
const nodeTool = plugin(
  "wordcount",
  "node",
  [{ id: "count", title: "Count words", paletteOnly: true }],
  "external",
);

describe("buildPluginNodes", () => {
  it("is empty without plugins so the welcome view shows", () => {
    expect(buildPluginNodes([], () => undefined)).toEqual([]);
  });

  it("lists each plugin with its install state and commands as children", () => {
    const nodes = buildPluginNodes([markitdown, nodeTool], (p) =>
      p.manifest.id === "markitdown"
        ? { manifestFingerprint: "x", installedAt: "2026-10-30T10:00:00.000Z" }
        : undefined,
    );
    expect(nodes.map((n) => n.id)).toEqual([
      "plugins.markitdown",
      "plugins.wordcount",
    ]);
    expect(nodes[0]).toMatchObject({
      label: "MarkItDown",
      description: "Installed",
      icon: "extensions",
      expanded: true,
    });
    expect(nodes[0].tooltip).toContain("Bundled");
    expect(nodes[0].children?.map((c) => [c.label, c.description])).toEqual([
      ["Convert to Markdown", ".docx, .pdf"],
      ["Open as Markdown", ".docx"],
    ]);
    expect(nodes[1]).toMatchObject({ description: "Ready" });
    expect(nodes[1].tooltip).toContain("External");
    expect(nodes[1].children?.[0]).toMatchObject({
      label: "Count words",
      description: "Command Palette",
      command: { command: "flow.plugins.runCommand" },
    });
  });

  it("offers the install command on a Python plugin that is not installed", () => {
    const [node] = buildPluginNodes([markitdown], () => undefined);
    expect(node).toMatchObject({
      description: "Not installed",
      iconColor: "charts.yellow",
    });
    expect(node.children?.[0]).toMatchObject({
      id: "plugins.markitdown.install",
      label: "Install dependencies",
      command: { command: "flow.plugins.installAllPlugins" },
    });
  });

  it("shows install progress for the plugin being installed", () => {
    const [node] = buildPluginNodes([markitdown], () => undefined, {
      installing: true,
    });
    expect(node).toMatchObject({
      description: "Installing…",
      icon: "loading~spin",
    });
  });
});
