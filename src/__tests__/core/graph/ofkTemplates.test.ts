/** @jest-environment node */
/** Spec 168: every starter template passes the real OFK engine. */
import { buildSideBundles, SIDE_BUNDLES_DIR } from "../../helpers/sideBundles";
import { loadOfkEngine } from "../../../core/graph/ofkEngine";
import { OFK_TEMPLATES } from "../../../webview/ofkTemplates";

describe("OFK starter templates", () => {
  beforeAll(() => {
    buildSideBundles();
  }, 120000);

  it.each(OFK_TEMPLATES.map((t) => [t.family, t.source]))(
    "%s renders without errors",
    async (family, source) => {
      const engine = loadOfkEngine(SIDE_BUNDLES_DIR);
      const r = await engine.render(source);
      expect(r.problems.filter((p) => p.severity === "error")).toEqual([]);
      expect(r.family).toBe(family);
      expect(r.svg).toMatch(/^<svg[\s>]/);
    },
  );
});
