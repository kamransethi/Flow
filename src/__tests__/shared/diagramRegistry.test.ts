/** @jest-environment node */
import { spawnSync } from "child_process";
import * as fs from "fs";
import * as path from "path";
import {
  cliDescriptorConfig,
  cliDiagramFormatForFilePath,
  cliInstallForFormat,
  diagramFileEditorFormatForFilePath,
  diagramFormatById,
  isCliDiagramFormatId,
} from "../../shared/diagramFormats";
import { DIAGRAM_FENCE_DESCRIPTORS } from "../../shared/diagramFences";
import { CLI_DIAGRAM_FORMAT_IDS } from "../../shared/diagramRegistry.generated";

const ROOT = path.resolve(__dirname, "../../..");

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

  it("includes the CLI view type in package.json for registered extensions", () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(ROOT, "package.json"), "utf8"),
    ) as {
      contributes: {
        customEditors: Array<{
          viewType: string;
          selector: Array<{ filenamePattern: string }>;
        }>;
      };
    };
    const entry = pkg.contributes.customEditors.find(
      (item) => item.viewType === "flow.cliDiagram",
    );
    expect(entry).toBeDefined();
    expect(entry?.selector.map((s) => s.filenamePattern)).toEqual([
      "*.mmd",
      "*.d2",
      "*.dot",
      "*.gv",
    ]);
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
      viewer: true,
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

  it("gives every CLI format an https download page and no managed artifact", () => {
    for (const id of CLI_DIAGRAM_FORMAT_IDS) {
      const install = cliInstallForFormat(id);
      expect(install?.docsUrl).toMatch(/^https:\/\//);
      expect(Object.keys(install ?? {})).toEqual(["docsUrl"]);
      expect(cliDescriptorConfig(id)?.id).toBe(id);
    }
  });
});
