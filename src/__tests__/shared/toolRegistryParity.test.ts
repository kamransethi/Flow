/** @jest-environment node */
/**
 * Spec 247 parity contract: one canonical registry drives CLI help, MCP
 * tools/list, LM catalog/package.json contributions and the generated docs
 * listing; deleted names are gone; help examples use only real flags.
 */
import { spawnSync } from "child_process";
import * as fs from "fs";
import * as path from "path";
import { TOOL_CATALOG } from "../../shared/toolCatalog";
import {
  CAPABILITIES,
  annotationsFor,
  cliCapabilities,
  cliCommandOf,
  cliFlagName,
  hintLabel,
  isWriteCapability,
  lmCapabilities,
  mcpCapabilities,
  surfaceNames,
  toolNameOf,
  waiverTable,
  type Capability,
} from "../../shared/toolRegistry";
import { COMMAND_HELP, HELP, validFlagsFor } from "../../cli/help";
import { MCP_TOOL_NAMES, toolsListPayload } from "../../cli/mcp";
import packageJson from "../../../package.json";

const ROOT = path.resolve(__dirname, "../../..");
const caps = CAPABILITIES as readonly Capability[];

const EXPECTED_STEMS = [
  "vault_overview",
  "search_docs",
  "semantic_search",
  "list_docs",
  "get_doc",
  "review_comments",
  "neighbourhood",
  "blast_radius",
  "find_issues",
  "suggest_links",
  "fix_broken_link",
  "add_related_link",
  "add_tag",
  "set_property",
  "create_note",
  "update_note",
  "append_note",
  "validate_markdown",
  "validate_diagram",
  "get_diagram",
  "search_icons",
  "diagram_syntax",
  "editor_context",
  "attach_vault",
  "list_vaults",
  "index_vault",
  "mcp_server",
  "doctor",
];

const EXPECTED_WAIVERS: Array<[string, string, string]> = [
  [
    "semantic_search",
    "cli",
    "Embeddings index + model lifecycle live in the extension host today; headless port is separate scope. Revisit when the index is a shared core service.",
  ],
  [
    "semantic_search",
    "mcp",
    "Embeddings index + model lifecycle live in the extension host today; headless port is separate scope. Revisit when the index is a shared core service.",
  ],
  ["editor_context", "cli", "Editor selection/cursor exist only in VS Code."],
  ["editor_context", "mcp", "Editor selection/cursor exist only in VS Code."],
  [
    "attach_vault",
    "cli",
    "MCP session state; CLI uses --workspace, LM uses open folders.",
  ],
  [
    "attach_vault",
    "lm",
    "MCP session state; CLI uses --workspace, LM uses open folders.",
  ],
  [
    "list_vaults",
    "cli",
    "MCP session state; CLI uses --workspace, LM uses open folders.",
  ],
  [
    "list_vaults",
    "lm",
    "MCP session state; CLI uses --workspace, LM uses open folders.",
  ],
  [
    "index_vault",
    "mcp",
    "Implicit indexing on attach/open; explicit refresh is a scripting/CI need.",
  ],
  [
    "index_vault",
    "lm",
    "Implicit indexing on attach/open; explicit refresh is a scripting/CI need.",
  ],
  ["mcp_server", "mcp", "Process entry point, not a capability."],
  ["mcp_server", "lm", "Process entry point, not a capability."],
];

const DELETED_MCP = [
  "search_notes",
  "get_vault_context",
  "get_note",
  "create_note",
  "update_note",
  "append_to_note",
  "attach_vault",
  "list_vaults",
  "flow_overview",
  "flow_list",
  "flow_search",
  "flow_doc",
  "flow_comments",
  "flow_blast",
  "flow_issues",
  "flow_orphans",
  "flow_unlinked",
  "flow_suggest",
  "flow_fix_link",
  "flow_link",
];
const DELETED_LM = [
  "flow_get_vault_overview",
  "flow_list_review_comments",
  "flow_get_neighbourhood",
  "flow_get_blast_radius",
  "flow_get_editor_context",
  "flow_get_diagram_syntax",
  "flow_create_note_from_template",
];
const DELETED_SOURCE = [
  ...DELETED_LM,
  "search_notes",
  "get_vault_context",
  "get_note",
  "append_to_note",
  "flow_overview",
  "flow_list",
  "flow_search",
  "flow_doc",
  "flow_comments",
  "flow_blast",
  "flow_issues",
  "flow_orphans",
  "flow_unlinked",
  "flow_suggest",
  "flow_fix_link",
  "flow_link",
];
const DELETED_CLI = [
  "overview",
  "list",
  "search",
  "doc",
  "comments",
  "neighbors",
  "blast",
  "issues",
  "orphans",
  "unlinked",
  "suggest",
  "fix-link",
  "link",
  "new-note",
  "index",
];

function allSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue;
      allSourceFiles(abs, out);
    } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
      out.push(abs);
    }
  }
  return out;
}

describe("canonical tool registry", () => {
  it("has the design capabilities plus doctor in order with exact surface counts", () => {
    expect(caps.map((c) => c.stem)).toEqual(EXPECTED_STEMS);
    expect(cliCapabilities()).toHaveLength(24);
    expect(mcpCapabilities()).toHaveLength(24);
    expect(lmCapabilities()).toHaveLength(24);
    expect(MCP_TOOL_NAMES).toHaveLength(24);
    expect(TOOL_CATALOG).toHaveLength(24);
  });

  it("enforces the exhaustive waiver table exactly", () => {
    expect(waiverTable().map((w) => [w.stem, w.surface, w.reason])).toEqual(
      EXPECTED_WAIVERS,
    );
    for (const cap of caps) {
      for (const surface of ["cli", "mcp", "lm"] as const) {
        expect(cap[surface]).toBe(!(surface in cap.waivers));
      }
    }
  });

  it("uses canonical names: CLI kebab stem and MCP/LM flow_<stem>", () => {
    for (const cap of caps) {
      const names = surfaceNames(cap);
      if (cap.cli) expect(names.cli).toBe(`flow ${cliCommandOf(cap)}`);
      if (cap.mcp) expect(names.mcp).toBe(toolNameOf(cap.stem));
      if (cap.lm) expect(names.lm).toBe(toolNameOf(cap.stem));
      expect(toolNameOf(cap.stem)).toBe(`flow_${cap.stem}`);
      if (cap.stem !== "mcp_server") {
        expect(cliCommandOf(cap)).toBe(cap.stem.replace(/_/g, "-"));
      }
    }
    expect(cliCommandOf(caps.find((c) => c.stem === "mcp_server")!)).toBe(
      "mcp",
    );
  });

  it("gives every capability an LM-grade description and a worked example", () => {
    for (const cap of caps) {
      expect(cap.description.length).toBeGreaterThan(120);
      expect(cap.description).toContain("Inputs:");
      expect(cap.description).toContain("Example");
      expect(cap.output.length).toBeGreaterThan(10);
      expect(cap.example.cli || cap.example.call).toBeTruthy();
      if (cap.cli) expect(cap.example.cli).toMatch(/^flow /);
      if (cap.mcp || cap.lm) expect(cap.example.call).toBeTruthy();
    }
  });

  it("shares one name, description, schema and annotations across CLI/MCP/LM", () => {
    const mcp = new Map(
      toolsListPayload().tools.map((t) => [t.name, t] as const),
    );
    const lm = new Map<string, (typeof TOOL_CATALOG)[number]>(
      TOOL_CATALOG.map((t) => [t.name as string, t]),
    );
    for (const cap of caps) {
      const annotations = annotationsFor(cap.hints);
      const schema = {
        type: "object",
        properties: { ...cap.inputSchema.properties },
        ...(cap.inputSchema.required?.length
          ? { required: [...cap.inputSchema.required] }
          : {}),
      };
      if (cap.mcp) {
        const tool = mcp.get(toolNameOf(cap.stem));
        expect(tool).toBeDefined();
        expect(tool?.description).toBe(cap.description);
        expect(tool?.inputSchema).toEqual(schema);
        expect(tool?.annotations).toEqual(annotations);
      }
      if (cap.lm) {
        const tool = lm.get(toolNameOf(cap.stem));
        expect(tool).toBeDefined();
        expect(tool?.modelDescription).toBe(cap.description);
        expect(tool?.inputSchema).toEqual(schema);
        expect(tool?.annotations).toEqual(annotations);
      }
      if (cap.cli) {
        const help = COMMAND_HELP[cliCommandOf(cap)];
        expect(help).toContain(cap.description);
        for (const key of Object.keys(cap.inputSchema.properties)) {
          if (key === "workspace") continue;
          expect(help).toContain(`--${cliFlagName(cap, key)}`);
        }
      }
    }
  });

  it("writes annotations: every write accepts dry_run / dry-run", () => {
    for (const cap of caps.filter(isWriteCapability)) {
      expect(cap.inputSchema.properties.dry_run).toBeDefined();
      expect(cap.description).toMatch(/dry_run|--dry-run/);
      if (cap.cli) {
        expect(validFlagsFor(cliCommandOf(cap))).toContain("dry-run");
      }
    }
    expect(hintLabel(caps.find((c) => c.stem === "append_note")!)).toBe("AW");
    expect(
      annotationsFor(caps.find((c) => c.stem === "append_note")!.hints)
        ?.idempotentHint,
    ).toBe(false);
    expect(
      annotationsFor(caps.find((c) => c.stem === "attach_vault")!.hints)
        ?.idempotentHint,
    ).toBe(false);
  });
});

describe("CLI help parity", () => {
  it("lists every CLI capability command with its summary and recipes", () => {
    for (const cap of cliCapabilities()) {
      expect(HELP).toContain(cliCommandOf(cap));
      expect(HELP).toContain(cap.summary);
      expect(COMMAND_HELP[cliCommandOf(cap)]).toContain("Exit codes:");
    }
    expect(HELP).toContain("Fix broken links");
    expect(HELP).toContain("Reattach orphans");
    expect(HELP).toContain("Clear review comments");
    expect(HELP).toContain("--workspace");
    expect(HELP).toContain("flow help");
  });

  it("uses only real flags in every help example", () => {
    const examples: string[] = [];
    for (const cap of caps) {
      if (cap.example.cli) examples.push(cap.example.cli);
    }
    for (const cmd of Object.keys(COMMAND_HELP)) {
      const block = COMMAND_HELP[cmd];
      const exampleSection = block.slice(block.indexOf("Examples:"));
      for (const match of exampleSection.matchAll(/\bflow [^\n`]+/g)) {
        const line = match[0].trim();
        if (line.includes("->")) continue;
        examples.push(line);
      }
    }
    expect(examples.length).toBeGreaterThan(20);
    for (const line of examples) {
      const tokens = line.match(/(?:[^\s"]+|"[^"]*")+/g) ?? [];
      const command = tokens[1];
      expect(COMMAND_HELP[command] || command === "mcp").toBeTruthy();
      const allowed = new Set(validFlagsFor(command));
      for (const token of tokens.slice(2)) {
        if (!token.startsWith("--")) continue;
        const flag = token.slice(2).split("=")[0];
        expect(allowed).toContain(flag);
      }
    }
  });

  it("has no deleted command names in CLI help or commands", () => {
    const commands = Object.keys(COMMAND_HELP);
    for (const old of DELETED_CLI) expect(commands).not.toContain(old);
    expect(commands).toContain("help");
    expect(commands).toHaveLength(25);
    for (const old of DELETED_CLI) {
      expect(HELP).not.toMatch(new RegExp(`^\\s+${old}(?:\\s|$)`, "m"));
    }
  });
});

describe("removed names and generated docs", () => {
  it("removes deleted MCP and LM names from every surface", () => {
    expect(MCP_TOOL_NAMES).toEqual(
      mcpCapabilities().map((c) => toolNameOf(c.stem)),
    );
    for (const old of DELETED_MCP) expect(MCP_TOOL_NAMES).not.toContain(old);
    const lmNames = TOOL_CATALOG.map((t) => t.name);
    for (const old of DELETED_LM) expect(lmNames).not.toContain(old);
    const contributed = (
      packageJson.contributes as {
        languageModelTools?: Array<{ name: string }>;
      }
    ).languageModelTools?.map((t) => t.name);
    expect(contributed).toEqual(lmNames);
  });

  it("leaves no deleted LM/MCP name in production source or package.json", () => {
    const banned = DELETED_SOURCE;
    const files = allSourceFiles(path.join(ROOT, "src"));
    for (const file of files) {
      const text = fs.readFileSync(file, "utf8");
      for (const name of banned) {
        expect({
          file: path.relative(ROOT, file),
          name,
          hit: new RegExp(`\\b${name}\\b`).test(text),
        }).toEqual({ file: path.relative(ROOT, file), name, hit: false });
      }
    }
    const pkg = fs.readFileSync(path.join(ROOT, "package.json"), "utf8");
    for (const name of DELETED_SOURCE) {
      expect(new RegExp(`\\b${name}\\b`).test(pkg)).toBe(false);
    }
    for (const rel of [
      "README.md",
      "docs/site/04.ai/02.agent-tools-and-cli.md",
      "docs/site/04.ai/03.cli.md",
      "skills/flow-markdown/SKILL.md",
      ".opencode/skills/flow-markdown/SKILL.md",
    ]) {
      const text = fs.readFileSync(path.join(ROOT, rel), "utf8");
      for (const name of DELETED_SOURCE) {
        expect({
          file: rel,
          name,
          hit: new RegExp(`\\b${name}\\b`).test(text),
        }).toEqual({ file: rel, name, hit: false });
      }
    }
  });

  it("keeps the generated docs region fresh and canonical", () => {
    const check = spawnSync(
      process.execPath,
      [path.join(ROOT, "scripts/generate-tool-docs.js"), "--check"],
      { cwd: ROOT, encoding: "utf8" },
    );
    expect(check.stderr).toBe("");
    expect(check.status).toBe(0);
    const page = fs.readFileSync(
      path.join(ROOT, "docs/site/04.ai/02.agent-tools-and-cli.md"),
      "utf8",
    );
    expect(page).toContain("<!-- generated: tool-registry -->");
    expect(page).toContain("<!-- /generated: tool-registry -->");
    for (const cap of caps) {
      expect(page).toContain(`#### ${cap.stem}`);
      if (cap.cli) expect(page).toContain(`flow ${cliCommandOf(cap)}`);
      if (cap.mcp || cap.lm) expect(page).toContain(toolNameOf(cap.stem));
    }
    for (const old of DELETED_SOURCE) {
      expect(new RegExp(`\\b${old}\\b`).test(page)).toBe(false);
    }
    for (const w of waiverTable()) expect(page).toContain(w.reason);
  });
});
