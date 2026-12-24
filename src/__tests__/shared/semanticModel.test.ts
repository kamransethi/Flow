import * as fs from "fs";
import * as path from "path";
import { SEMANTIC_MODEL, semanticPhaseLabel } from "../../shared/semanticModel";

const MANIFEST = path.join(
  __dirname,
  "..",
  "..",
  "..",
  "flow-assets",
  "models",
  "manifest.json",
);

interface ManifestModel {
  id: string;
  revision: string;
  dtype: string;
  dimensions: number;
  maxTokens: number;
  files: Record<string, string>;
}

describe("SEMANTIC_MODEL", () => {
  it("matches flow-assets/models/manifest.json", () => {
    const manifest = JSON.parse(fs.readFileSync(MANIFEST, "utf8")) as {
      models: ManifestModel[];
    };
    const model = manifest.models.find((m) => m.id === SEMANTIC_MODEL.id);
    expect(model).toBeDefined();
    expect(model?.revision).toBe(SEMANTIC_MODEL.revision);
    expect(model?.dtype).toBe(SEMANTIC_MODEL.dtype);
    expect(model?.dimensions).toBe(SEMANTIC_MODEL.dimensions);
    expect(model?.maxTokens).toBe(SEMANTIC_MODEL.maxTokens);
    expect(model?.files).toEqual(SEMANTIC_MODEL.files);
  });

  it("labels every phase", () => {
    expect(semanticPhaseLabel({ phase: "off" })).toBe("Off");
    expect(semanticPhaseLabel({ phase: "downloading" })).toBe(
      "Downloading model",
    );
    expect(semanticPhaseLabel({ phase: "indexing" })).toBe("Indexing");
    expect(semanticPhaseLabel({ phase: "ready" })).toBe("Ready");
    expect(semanticPhaseLabel({ phase: "error" })).toBe("Error");
  });
});
