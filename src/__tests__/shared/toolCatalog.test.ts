/** @jest-environment node */
/**
 * Spec 176/232: the shared LM tool catalog drives package.json contributions
 * and the LM handler map; the CLI MCP adapter keeps separate specs whose
 * overlapping write-tool hints are pinned by src/__tests__/cli/mcp.test.ts.
 * These tests prove the catalog metadata and all four hints are complete, its
 * zod schemas compile, and the generator detects and repairs drift in
 * package.json without touching anything else.
 */
import { spawnSync } from "child_process";
import * as fs from "fs";
import { createRequire } from "module";
import * as os from "os";
import * as path from "path";
import { z } from "zod";
import { TOOL_CATALOG, type ToolName } from "../../shared/toolCatalog";
import type { ToolAnnotations } from "../../shared/toolHints";

const ROOT = path.resolve(__dirname, "../../..");
const GENERATOR = path.join(ROOT, "scripts/generate-lm-tools.js");
const PACKAGE_FILE = path.join(ROOT, "package.json");
const requireScript = createRequire(__filename);

const sorted = (xs: Iterable<string>) => [...xs].sort();

const EXPECTED_REQUIRED: Record<ToolName, string[]> = {
  flow_search_docs: ["query"],
  flow_semantic_search: ["query"],
  flow_list_docs: [],
  flow_get_vault_overview: [],
  flow_get_doc: ["doc"],
  flow_list_review_comments: ["doc"],
  flow_get_neighbourhood: ["doc"],
  flow_get_blast_radius: ["doc"],
  flow_find_issues: ["kind"],
  flow_get_editor_context: [],
  flow_validate_markdown: ["content"],
  flow_validate_diagram: ["kind", "source"],
  flow_get_diagram: ["path"],
  flow_search_icons: ["query", "target"],
  flow_get_diagram_syntax: ["kind"],
  flow_fix_broken_link: ["file", "target", "replacement"],
  flow_add_tag: ["file", "tag"],
  flow_set_property: ["file", "key", "value"],
  flow_create_note_from_template: ["path"],
};

const EXPECTED_ANNOTATIONS: Record<ToolName, ToolAnnotations> = {
  flow_search_docs: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  flow_semantic_search: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  flow_list_docs: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  flow_get_vault_overview: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  flow_get_doc: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  flow_list_review_comments: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  flow_get_neighbourhood: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  flow_get_blast_radius: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  flow_find_issues: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  flow_get_editor_context: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  flow_validate_markdown: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  flow_validate_diagram: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  flow_get_diagram: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  flow_search_icons: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  flow_get_diagram_syntax: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  flow_fix_broken_link: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  flow_add_tag: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  flow_set_property: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  flow_create_note_from_template: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
};

function runGenerator(args: string[]) {
  return spawnSync(process.execPath, [GENERATOR, ...args], {
    cwd: ROOT,
    encoding: "utf8",
  });
}

describe("shared tool catalog", () => {
  it("has unique flow_ names and unique tool reference names", () => {
    const names = TOOL_CATALOG.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name).toMatch(/^flow_[a-z_]+$/);

    const refs = TOOL_CATALOG.map((t) => t.toolReferenceName);
    expect(new Set(refs).size).toBe(refs.length);
    for (const ref of refs) expect(ref).toMatch(/^[a-z0-9-]+$/);
  });

  it("has complete display metadata for every tool", () => {
    for (const tool of TOOL_CATALOG) {
      expect(tool.displayName.trim().length).toBeGreaterThan(0);
      expect(tool.modelDescription.trim().length).toBeGreaterThan(20);
      expect(tool.icon).toMatch(/^\$\([a-z0-9-]+\)$/);
    }
  });

  it("declares all four annotations with the exact mapping for every tool", () => {
    expect(sorted(TOOL_CATALOG.map((t) => t.name))).toEqual(
      sorted(Object.keys(EXPECTED_ANNOTATIONS)),
    );
    const hintKeys: Array<keyof ToolAnnotations> = [
      "readOnlyHint",
      "destructiveHint",
      "idempotentHint",
      "openWorldHint",
    ];
    for (const tool of TOOL_CATALOG) {
      for (const key of hintKeys) {
        expect(typeof tool.annotations[key]).toBe("boolean");
      }
      expect(tool.annotations).toEqual(EXPECTED_ANNOTATIONS[tool.name]);
    }
  });

  it("compiles every schema and keeps the expected required keys", () => {
    for (const tool of TOOL_CATALOG) {
      const json = z.toJSONSchema(z.object(tool.inputSchema), {
        io: "input",
      }) as {
        type?: string;
        properties?: Record<string, unknown>;
        required?: string[];
      };
      expect(json.type).toBe("object");
      expect(Object.keys(json.properties ?? {})).toEqual(
        Object.keys(tool.inputSchema),
      );
      expect(sorted(json.required ?? [])).toEqual(
        sorted(EXPECTED_REQUIRED[tool.name]),
      );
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
    const { buildLanguageModelTools, loadCatalog } = requireScript(
      GENERATOR,
    ) as {
      buildLanguageModelTools: (catalog: typeof TOOL_CATALOG) => unknown;
      loadCatalog: () => typeof TOOL_CATALOG;
    };
    const first = buildLanguageModelTools(loadCatalog());
    const second = buildLanguageModelTools(loadCatalog());
    expect(second).toEqual(first);
    const pkg = JSON.parse(fs.readFileSync(PACKAGE_FILE, "utf8")) as {
      contributes: { languageModelTools: unknown };
    };
    expect(first).toEqual(pkg.contributes.languageModelTools);
  });
});
