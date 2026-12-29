/** @jest-environment node */
/**
 * Spec 247: the LM catalog is derived from the canonical registry and
 * `scripts/generate-lm-tools.js` keeps package.json in sync without touching
 * anything else.
 */
import { spawnSync } from "child_process";
import * as fs from "fs";
import { createRequire } from "module";
import * as os from "os";
import * as path from "path";
import { TOOL_CATALOG } from "../../shared/toolCatalog";
import { CAPABILITY_BY_STEM } from "../../shared/toolRegistry";

const ROOT = path.resolve(__dirname, "../../..");
const GENERATOR = path.join(ROOT, "scripts/generate-lm-tools.js");
const PACKAGE_FILE = path.join(ROOT, "package.json");
const requireScript = createRequire(__filename);

function runGenerator(args: string[]) {
  return spawnSync(process.execPath, [GENERATOR, ...args], {
    cwd: ROOT,
    encoding: "utf8",
  });
}

describe("derived tool catalog", () => {
  it("has 23 unique flow_ names and unique reference names", () => {
    const names = TOOL_CATALOG.map((t) => t.name);
    expect(names).toHaveLength(23);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name).toMatch(/^flow_[a-z_]+$/);
    const refs = TOOL_CATALOG.map((t) => t.toolReferenceName);
    expect(new Set(refs).size).toBe(refs.length);
    for (const ref of refs) expect(ref).toMatch(/^[a-z0-9-]+$/);
  });

  it("derives descriptions, schemas and annotations from the registry", () => {
    for (const tool of TOOL_CATALOG) {
      const stem = tool.name.replace(/^flow_/, "");
      const cap = CAPABILITY_BY_STEM.get(stem);
      expect(cap).toBeDefined();
      expect(tool.modelDescription).toBe(cap?.description);
      expect(tool.displayName.length).toBeGreaterThan(0);
      expect(tool.icon).toMatch(/^\$\([a-z0-9-]+\)$/);
      expect(tool.inputSchema.type).toBe("object");
      expect(Object.keys(tool.inputSchema.properties)).toEqual(
        Object.keys(cap?.inputSchema.properties ?? {}),
      );
    }
  });

  it("declares all four annotations as booleans for every tool", () => {
    for (const tool of TOOL_CATALOG) {
      for (const key of [
        "readOnlyHint",
        "destructiveHint",
        "idempotentHint",
        "openWorldHint",
      ] as const) {
        expect(typeof tool.annotations[key]).toBe("boolean");
      }
    }
  });
});

describe("package.json languageModelTools generator", () => {
  it("passes --check on the current package.json", () => {
    const r = runGenerator(["--check"]);
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
  });

  it("detects drift in a temp package.json, repairs it, and leaves other fields alone", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "flow-lm-tools-"));
    try {
      const tmpPkg = path.join(tmp, "package.json");
      const originalRaw = fs.readFileSync(PACKAGE_FILE, "utf8");
      const original = JSON.parse(originalRaw) as {
        contributes: {
          languageModelTools: Array<{ modelDescription: string }>;
        };
      };
      const drifted = JSON.parse(originalRaw) as typeof original & {
        contributes: typeof original.contributes & {
          toolCatalogProbe?: { keep: boolean };
        };
      };
      drifted.contributes.languageModelTools[0].modelDescription += " drift";
      drifted.contributes.toolCatalogProbe = { keep: true };
      fs.writeFileSync(tmpPkg, `${JSON.stringify(drifted, null, 2)}\n`, "utf8");

      const failed = runGenerator(["--check", "--package", tmpPkg]);
      expect(failed.status).not.toBe(0);
      expect(failed.stderr).toMatch(/out of date/i);

      const repaired = runGenerator(["--package", tmpPkg]);
      expect(repaired.status).toBe(0);

      const expected = {
        ...drifted,
        contributes: {
          ...drifted.contributes,
          languageModelTools: original.contributes.languageModelTools,
        },
      };
      expect(fs.readFileSync(tmpPkg, "utf8")).toBe(
        `${JSON.stringify(expected, null, 2)}\n`,
      );
      expect(runGenerator(["--check", "--package", tmpPkg]).status).toBe(0);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("is deterministic and already matches package.json", () => {
    const { buildLanguageModelTools, loadRegistry } = requireScript(
      GENERATOR,
    ) as {
      buildLanguageModelTools: (registry: unknown) => unknown;
      loadRegistry: () => unknown;
    };
    const first = buildLanguageModelTools(loadRegistry());
    const second = buildLanguageModelTools(loadRegistry());
    expect(second).toEqual(first);
    const pkg = JSON.parse(fs.readFileSync(PACKAGE_FILE, "utf8")) as {
      contributes: { languageModelTools: unknown };
    };
    expect(first).toEqual(pkg.contributes.languageModelTools);
  });
});
