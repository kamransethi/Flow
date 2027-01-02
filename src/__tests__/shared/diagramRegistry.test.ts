/** @jest-environment node */
import { spawnSync } from "child_process";
import * as fs from "fs";
import { createRequire } from "module";
import * as path from "path";
import * as os from "os";
import {
  cliDescriptorConfig,
  cliDiagramFormatForFilePath,
  cliInstallForFormat,
  diagramAgentCapabilities,
  diagramExportCapabilities,
  diagramFileEditorFormatForFilePath,
  diagramFormatById,
  diagramFormatByFenceOrAlias,
  diagramFormatForFilePath,
  isCliDiagramFormatId,
} from "../../shared/diagramFormats";
import { DIAGRAM_FENCE_DESCRIPTORS } from "../../shared/diagramFences";
import {
  CLI_DIAGRAM_FORMAT_IDS,
  DIAGRAM_FORMATS,
} from "../../shared/diagramRegistry.generated";

const ROOT = path.resolve(__dirname, "../../..");
const requireGenerator = createRequire(__filename);
const generator = requireGenerator(
  path.join(ROOT, "scripts/lib/diagramRegistry.js"),
) as {
  validate: (registry: unknown) => void;
  renderGeneratedTs: (registry: unknown) => string;
  applyPackageContribution: (pkg: unknown, registry: unknown) => unknown;
  scanLegacySymbols: (root: string, registry: unknown) => string[];
};

const fixtureRegistry = (formats: unknown[]) => ({ version: 2, formats });

describe("diagram format registry", () => {
  it("generated output and package customEditors are current", () => {
    const result = spawnSync(
      process.execPath,
      [path.join(ROOT, "scripts/generate-diagram-registry.js"), "--check"],
      { cwd: ROOT, encoding: "utf8" },
    );
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("up to date");
  });

  it("source scan rejects legacy symbols and per-format router branches", () => {
    const registry = JSON.parse(
      fs.readFileSync(
        path.join(ROOT, "src/shared/diagramFormats.json"),
        "utf8",
      ),
    );
    expect(generator.scanLegacySymbols(ROOT, registry)).toEqual([]);
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), "flow-scan-"));
    try {
      fs.mkdirSync(path.join(temp, "src/editor"), { recursive: true });
      fs.writeFileSync(
        path.join(temp, "src/editor/diagramViewerPanel.ts"),
        'const x = kind === "mermaid" ? 1 : 2;\n// DiagramViewerKind\n',
      );
      const problems = generator.scanLegacySymbols(temp, registry);
      expect(problems.join("\n")).toContain("DiagramViewerKind");
      expect(problems.join("\n")).toContain(
        'per-format router branch on "mermaid"',
      );
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  });

  it("declares d2 and dot as CLI formats with fences and file extensions", () => {
    expect(CLI_DIAGRAM_FORMAT_IDS).toEqual(["d2", "dot"]);
    expect(isCliDiagramFormatId("d2")).toBe(true);
    expect(isCliDiagramFormatId("mermaid")).toBe(false);
    expect(cliDiagramFormatForFilePath("/work/arch.D2")?.id).toBe("d2");
    expect(cliDiagramFormatForFilePath("/work/graph.gv")?.id).toBe("dot");
    expect(cliDiagramFormatForFilePath("/work/notes.md")).toBeUndefined();
    expect(DIAGRAM_FENCE_DESCRIPTORS.d2.nodeType).toBe("d2");
    expect(diagramFormatById("dot")?.extensions).toContain(".dot");
  });

  it("includes the generic diagram editor and legacy aliases in package.json", () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(ROOT, "package.json"), "utf8"),
    ) as {
      activationEvents: string[];
      contributes: {
        customEditors: Array<{
          viewType: string;
          priority?: string;
          selector: Array<{ filenamePattern: string }>;
        }>;
      };
    };
    const entry = pkg.contributes.customEditors.find(
      (item) => item.viewType === "flow.diagram",
    );
    expect(entry).toBeDefined();
    expect(entry?.priority).toBe("default");
    expect(entry?.selector.map((s) => s.filenamePattern)).toEqual([
      "*.mmd",
      "*.ofk",
      "*.d2",
      "*.dot",
      "*.gv",
    ]);
    const legacy = pkg.contributes.customEditors.find(
      (item) => item.viewType === "flow.cliDiagram",
    );
    expect(legacy?.priority).toBe("option");
    expect(legacy?.selector.map((s) => s.filenamePattern)).toEqual(
      entry?.selector.map((s) => s.filenamePattern),
    );
    expect(pkg.activationEvents).toContain("onCustomEditor:flow.diagram");
    expect(pkg.activationEvents).toContain("onCustomEditor:flow.cliDiagram");
    expect(pkg.activationEvents).toContain("onCustomEditor:flow.ofk");
  });

  it("opens .mmd files in the diagram file editor like .d2 (spec 253)", () => {
    // Mermaid is webview-rendered, not a CLI format: CLI lookups must not
    // claim it, but the preview-first file editor must.
    expect(diagramFormatById("mermaid")?.extensions).toEqual([".mmd"]);
    expect(diagramFileEditorFormatForFilePath("/work/flow.mmd")?.id).toBe(
      "mermaid",
    );
    expect(diagramFileEditorFormatForFilePath("/work/FLOW.MMD")?.id).toBe(
      "mermaid",
    );
    expect(diagramFileEditorFormatForFilePath("/work/arch.d2")?.id).toBe("d2");
    expect(diagramFileEditorFormatForFilePath("/work/graph.gv")?.id).toBe(
      "dot",
    );
    expect(
      diagramFileEditorFormatForFilePath("/work/notes.md"),
    ).toBeUndefined();
    expect(cliDiagramFormatForFilePath("/work/flow.mmd")).toBeUndefined();
  });

  it("registers DMN like BPMN across formats, fences, editors and graph mapping", () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(ROOT, "package.json"), "utf8"),
    ) as {
      contributes: {
        customEditors: Array<{
          viewType: string;
          displayName: string;
          selector: Array<{ filenamePattern: string }>;
        }>;
        configurationDefaults: {
          "workbench.editorAssociations": Record<string, string>;
        };
        configuration: {
          properties: Record<string, { default?: unknown }>;
        };
      };
    };
    const entry = pkg.contributes.customEditors.find(
      (item) => item.viewType === "flow.dmn",
    );
    expect(entry).toBeDefined();
    expect(entry?.displayName).toBe("%customEditor.dmn.displayName%");
    expect(entry?.selector.map((s) => s.filenamePattern)).toEqual(["*.dmn"]);
    expect(
      pkg.contributes.configurationDefaults["workbench.editorAssociations"][
        "{git,gitlens,git-show}:/**/*.{dmn}"
      ],
    ).toBe("default");
    expect(
      pkg.contributes.configuration.properties["flow.indexer.indexedFileTypes"]
        .default,
    ).toContain(".dmn");
    const nls = JSON.parse(
      fs.readFileSync(path.join(ROOT, "package.nls.json"), "utf8"),
    ) as Record<string, string>;
    expect(nls["customEditor.dmn.displayName"]).toBe("Flow DMN Editor");
    expect(diagramFormatById("dmn")?.extensions).toEqual([".dmn"]);
    expect(DIAGRAM_FENCE_DESCRIPTORS.dmn).toMatchObject({
      output: "svg",
      inlineTextCard: false,
      viewer: false,
      externalPreview: true,
    });
  });

  it("registers Form across formats, fences, editors and graph mapping", () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(ROOT, "package.json"), "utf8"),
    ) as {
      contributes: {
        customEditors: Array<{
          viewType: string;
          displayName: string;
          selector: Array<{ filenamePattern: string }>;
        }>;
        configurationDefaults: {
          "workbench.editorAssociations": Record<string, string>;
        };
        configuration: {
          properties: Record<string, { default?: unknown }>;
        };
      };
    };
    const entry = pkg.contributes.customEditors.find(
      (item) => item.viewType === "flow.form",
    );
    expect(entry).toBeDefined();
    expect(entry?.displayName).toBe("%customEditor.form.displayName%");
    expect(entry?.selector.map((s) => s.filenamePattern)).toEqual(["*.form"]);
    expect(
      pkg.contributes.configurationDefaults["workbench.editorAssociations"][
        "{git,gitlens,git-show}:/**/*.{form}"
      ],
    ).toBe("default");
    expect(
      pkg.contributes.configuration.properties["flow.indexer.indexedFileTypes"]
        .default,
    ).toContain(".form");
    const nls = JSON.parse(
      fs.readFileSync(path.join(ROOT, "package.nls.json"), "utf8"),
    ) as Record<string, string>;
    expect(nls["customEditor.form.displayName"]).toBe("Flow Form Editor");
    expect(diagramFormatById("form")?.extensions).toEqual([".form"]);
    expect(DIAGRAM_FENCE_DESCRIPTORS.form).toMatchObject({
      output: "svg",
      inlineTextCard: false,
      viewer: false,
      previewSvgSelector: null,
      externalPreview: false,
    });
    expect(diagramFormatById("form")?.modeler).toMatchObject({
      engine: "form",
      bundle: "form-panel.js",
      initGlobal: "FLOW_FORM_INIT",
      titleLabel: "Form",
      previewCodec: null,
      viewType: "flow.form",
      panelViewType: "flowForm",
    });
  });

  it("exposes registry-driven agent and export capability flags for every row", () => {
    for (const row of DIAGRAM_FORMATS) {
      expect(diagramAgentCapabilities(row.id)).toEqual(row.agent);
      expect(diagramExportCapabilities(row.id)).toEqual(row.export);
    }
    expect(diagramExportCapabilities("drawio")).toEqual([]);
    expect(diagramAgentCapabilities("bpmn")).toEqual({
      validate: false,
      get: false,
      syntax: false,
    });
  });

  it("gives every CLI format an https download page and no managed artifact", () => {
    for (const id of CLI_DIAGRAM_FORMAT_IDS) {
      const install = cliInstallForFormat(id);
      expect(install?.docsUrl).toMatch(/^https:\/\//);
      expect(Object.keys(install ?? {})).toEqual(["docsUrl"]);
      expect(cliDescriptorConfig(id)?.id).toBe(id);
    }
  });

  it("covers canvas, modeler and external formats in schema v2", () => {
    expect(DIAGRAM_FORMATS.every((format) => format.engine.kind)).toBe(true);
    const ofkCanvas = diagramFormatById("ofk-canvas");
    expect(ofkCanvas?.extensions).toEqual([".openflow.json"]);
    expect(ofkCanvas?.interaction).toBe("canvas");
    expect(ofkCanvas?.embed.inline).toBe(false);
    expect(diagramFormatForFilePath("/work/board.openflow.json")?.id).toBe(
      "ofk-canvas",
    );

    const drawio = diagramFormatById("drawio");
    expect(drawio?.interaction).toBe("external");
    expect(drawio?.extensions).toEqual([".drawio.svg"]);
    expect(drawio?.cli).toBeUndefined();
    expect(drawio?.export).toEqual([]);
    expect(diagramFormatForFilePath("/work/arch.drawio.svg")?.id).toBe(
      "drawio",
    );

    expect(diagramFormatByFenceOrAlias("drawing")?.id).toBe("excalidraw");
    expect(diagramFormatForFilePath("/work/board.excalidraw")?.id).toBe(
      "excalidraw",
    );
    expect(DIAGRAM_FENCE_DESCRIPTORS.excalidraw).toMatchObject({
      linkedFormat: "drawing",
      externalPreview: true,
    });
  });

  it("generates a PlantUML CLI row with no adapter code", () => {
    const plantuml = {
      id: "plantuml",
      label: "PlantUML",
      aliases: ["puml"],
      fence: "plantuml",
      extensions: [".puml"],
      icon: "type-hierarchy",
      accent: "green",
      docs: "PlantUML diagrams.",
      engine: {
        kind: "cli",
        adapter: null,
        bundle: null,
        hostTwin: null,
      },
      cli: {
        id: "plantuml",
        commandCandidates: ["plantuml"],
        versionArgs: ["-version"],
        inputExtension: ".puml",
        outputExtension: ".svg",
        timeoutMs: 30000,
        renderArgs: ["-tsvg", "-o", "{output}", "{input}"],
        install: {
          docsUrl: "https://plantuml.com/download",
          hint: "Install Java first.",
        },
      },
      interaction: "text",
      embed: { inline: true, external: true },
      fileEditor: "flow.diagram",
      viewer: { open: true, sourcePane: true, minimap: true },
      save: { inline: "apply-to-note", external: "save-file" },
      export: ["svg"],
      agent: { validate: true, get: true, syntax: true },
      card: {
        nodeType: "plantuml",
        linkedFormat: null,
        output: "svg",
        previewSvgSelector: null,
        externalPreview: false,
      },
    };
    const registry = fixtureRegistry([plantuml]);
    expect(() => generator.validate(registry)).not.toThrow();
    const generated = generator.renderGeneratedTs(registry);
    expect(generated).toContain('"plantuml"');
    expect(generated).toContain('"puml": "plantuml"');
    expect(generated).toContain("CLI_DIAGRAM_FORMAT_IDS");
    const pkg = generator.applyPackageContribution(
      { contributes: { customEditors: [] }, activationEvents: [] },
      registry,
    ) as {
      contributes: {
        customEditors: Array<{
          viewType: string;
          selector: Array<{ filenamePattern: string }>;
        }>;
      };
    };
    const editor = pkg.contributes.customEditors.find(
      (entry) => entry.viewType === "flow.diagram",
    );
    expect(editor?.selector.map((s) => s.filenamePattern)).toEqual(["*.puml"]);
  });

  it("generates a Vega-Lite side-bundle row plus adapter", () => {
    const vegaLite = {
      id: "vega-lite",
      label: "Vega-Lite",
      aliases: ["vl"],
      fence: "vega-lite",
      extensions: [".vl.json"],
      icon: "graph-line",
      accent: "blue",
      docs: "Vega-Lite charts.",
      engine: {
        kind: "side-bundle",
        adapter: "vega-lite",
        bundle: "vega-lite-engine.js",
        hostTwin: "vega-lite-engine.js",
      },
      interaction: "text",
      embed: { inline: true, external: true },
      fileEditor: "flow.diagram",
      viewer: { open: true, sourcePane: true, minimap: true },
      save: { inline: "apply-to-note", external: "save-file" },
      export: ["svg"],
      agent: { validate: true, get: true, syntax: true },
      card: {
        nodeType: "vega-lite",
        linkedFormat: "vega-lite",
        output: "svg",
        previewSvgSelector: null,
        externalPreview: false,
      },
    };
    const registry = fixtureRegistry([vegaLite]);
    expect(() => generator.validate(registry)).not.toThrow();
    const generated = generator.renderGeneratedTs(registry);
    expect(generated).toContain('"adapter": "vega-lite"');
    expect(generated).toContain('"vl": "vega-lite"');
  });

  it("rejects duplicate ids, fences, aliases and extensions", () => {
    const base = {
      id: "alpha",
      label: "Alpha",
      aliases: ["a"],
      fence: "alpha",
      extensions: [".alpha"],
      icon: "type-hierarchy",
      accent: "blue",
      docs: "Alpha.",
      engine: { kind: "cli", adapter: null, bundle: null, hostTwin: null },
      cli: {
        id: "alpha",
        commandCandidates: ["alpha"],
        versionArgs: ["--version"],
        inputExtension: ".alpha",
        outputExtension: ".svg",
        timeoutMs: 1000,
        renderArgs: ["{input}", "{output}"],
      },
      interaction: "text",
      embed: { inline: true, external: true },
      fileEditor: "flow.diagram",
      viewer: { open: true, sourcePane: true, minimap: true },
      save: { inline: "apply-to-note", external: "save-file" },
      export: ["svg"],
      agent: { validate: true, get: true, syntax: true },
      card: {
        nodeType: "alpha",
        linkedFormat: null,
        output: "svg",
        previewSvgSelector: null,
        externalPreview: false,
      },
    };
    const duplicate = (patch: Record<string, unknown>) =>
      fixtureRegistry([base, { ...base, ...patch }]);
    expect(() =>
      generator.validate(
        duplicate({
          id: "alpha",
          fence: "beta",
          aliases: ["b"],
          extensions: [".beta"],
        }),
      ),
    ).toThrow(/duplicate format id/);
    expect(() =>
      generator.validate(
        duplicate({
          id: "beta",
          fence: "alpha",
          aliases: ["b"],
          extensions: [".beta"],
        }),
      ),
    ).toThrow(/duplicate fence/);
    expect(() =>
      generator.validate(
        duplicate({
          id: "beta",
          fence: "beta",
          aliases: ["a"],
          extensions: [".beta"],
        }),
      ),
    ).toThrow(/duplicate alias/);
    expect(() =>
      generator.validate(
        duplicate({
          id: "beta",
          fence: "beta",
          aliases: ["b"],
          extensions: [".alpha"],
        }),
      ),
    ).toThrow(/duplicate extension/);
  });
});
