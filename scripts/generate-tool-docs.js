#!/usr/bin/env node
/**
 * generate-tool-docs.js (spec 247)
 *
 * Regenerates the canonical capability listing in
 * `docs/site/04.ai/02.agent-tools-and-cli.md` from the shared tool registry.
 * Hand-written prose stays around the marked region; only the content between
 * `<!-- generated: tool-registry -->` and `<!-- /generated: tool-registry -->`
 * is replaced. `--check` fails when the region is stale (part of lint:all).
 */
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const REGISTRY_FILE = path.join(ROOT, "src/shared/toolRegistry.ts");
const DOCS_FILE = path.join(ROOT, "docs/site/04.ai/02.agent-tools-and-cli.md");
const START = "<!-- generated: tool-registry -->";
const END = "<!-- /generated: tool-registry -->";

function loadRegistry() {
  const esbuild = require("esbuild");
  const { outputFiles } = esbuild.buildSync({
    entryPoints: [REGISTRY_FILE],
    bundle: true,
    write: false,
    format: "cjs",
    platform: "node",
    logLevel: "silent",
  });
  const module = { exports: {} };
  // eslint-disable-next-line no-new-func
  new Function("module", "exports", "require", outputFiles[0].text)(
    module,
    module.exports,
    require,
  );
  return module.exports;
}

const cell = (text) => String(text).replace(/\|/g, "\\|").replace(/\n/g, " ");
const code = (text) => `\`${String(text).replace(/`/g, "\\`")}\``;

function defaultText(prop) {
  if (prop.default === undefined) return "—";
  if (Array.isArray(prop.default))
    return prop.default.length ? code(JSON.stringify(prop.default)) : "none";
  return code(JSON.stringify(prop.default));
}

function renderToolRegistryRegion(registry) {
  const caps = registry.CAPABILITIES;
  const waiverRows = registry.waiverTable();
  const waiverIndex = new Map();
  waiverRows.forEach((row, i) => {
    const key = `${row.stem}:${row.surface}`;
    waiverIndex.set(key, i + 1);
  });
  const lines = [];
  lines.push("### Capability table");
  lines.push("");
  lines.push(
    "| Capability | CLI | MCP / LM tool | Writes? | One-line summary |",
  );
  lines.push("| --- | --- | --- | --- | --- |");
  for (const cap of caps) {
    const cli = cap.cli
      ? code(`flow ${registry.cliCommandOf(cap)}`)
      : `— (waiver ${waiverIndex.get(`${cap.stem}:cli`)})`;
    const mcpNames = [];
    if (cap.mcp) mcpNames.push("MCP");
    if (cap.lm) mcpNames.push("LM");
    let toolCell = "—";
    if (cap.mcp || cap.lm) {
      toolCell = code(registry.toolNameOf(cap.stem));
      if (!cap.mcp) {
        toolCell += ` (LM only; MCP waiver ${waiverIndex.get(`${cap.stem}:mcp`)})`;
      } else if (!cap.lm) {
        toolCell += ` (MCP only; LM waiver ${waiverIndex.get(`${cap.stem}:lm`)})`;
      }
    } else {
      toolCell = `— (waivers ${waiverIndex.get(`${cap.stem}:mcp`)}, ${waiverIndex.get(`${cap.stem}:lm`)})`;
    }
    const writes = registry.isWriteCapability(cap)
      ? "Yes (dry-run)"
      : cap.stem === "index_vault"
        ? "Cache only"
        : cap.hints === "attach"
          ? "Session only"
          : cap.hints === null
            ? "—"
            : "No";
    lines.push(
      `| ${code(cap.stem)} | ${cli} | ${toolCell} | ${writes} | ${cell(cap.summary)} |`,
    );
  }
  lines.push("");
  lines.push("#### Surface waivers");
  lines.push("");
  waiverRows.forEach((row, i) => {
    lines.push(
      `${i + 1}. **${row.stem}** (${row.surface.toUpperCase()}): ${row.reason}`,
    );
  });
  lines.push("");
  lines.push("### Capability reference");
  lines.push("");
  for (const cap of caps) {
    lines.push(`#### ${cap.stem}`);
    lines.push("");
    lines.push(cap.description);
    lines.push("");
    lines.push("**Inputs**");
    lines.push("");
    const props = Object.entries(cap.inputSchema.properties);
    if (props.length === 0) {
      lines.push("No inputs.");
    } else {
      lines.push("| Input | Type | Required | Default | Description |");
      lines.push("| --- | --- | --- | --- | --- |");
      for (const [name, prop] of props) {
        const required = (cap.inputSchema.required ?? []).includes(name)
          ? "Yes"
          : "No";
        const type = prop.enum
          ? `${prop.type} (${prop.enum.join(" / ")})`
          : prop.type;
        lines.push(
          `| ${code(name)} | ${cell(type)} | ${required} | ${defaultText(prop)} | ${cell(prop.description)} |`,
        );
      }
    }
    if (cap.cliOnlyFlags && cap.cliOnlyFlags.length > 0) {
      lines.push("");
      lines.push("**CLI-only input flags**");
      lines.push("");
      for (const flag of cap.cliOnlyFlags) {
        lines.push(
          `- ${code(`--${flag.name}${flag.kind === "value" ? " <path>" : ""}`)} — ${flag.description}`,
        );
      }
    }
    lines.push("");
    lines.push("**Surface names**");
    lines.push("");
    const names = [];
    if (cap.cli)
      names.push(`CLI: ${code(`flow ${registry.cliCommandOf(cap)}`)}`);
    if (cap.mcp) names.push(`MCP: ${code(registry.toolNameOf(cap.stem))}`);
    if (cap.lm) names.push(`LM: ${code(registry.toolNameOf(cap.stem))}`);
    lines.push(names.join(" · "));
    const missing = ["cli", "mcp", "lm"].filter((s) => !cap[s]);
    if (missing.length > 0) {
      lines.push("");
      lines.push(
        `Not on: ${missing.map((s) => `${s.toUpperCase()} (${cap.waivers[s]})`).join("; ")}.`,
      );
    }
    lines.push("");
    lines.push("**Example**");
    lines.push("");
    if (cap.example.cli) {
      lines.push("```bash");
      lines.push(cap.example.cli);
      lines.push("```");
      lines.push("");
    }
    if (cap.example.call) {
      lines.push(`MCP / LM call shape: ${code(cap.example.call)}`);
      lines.push("");
    }
    lines.push(`**Output:** ${cap.output}`);
    lines.push("");
    lines.push(
      `**Safety:** ${
        registry.isWriteCapability(cap)
          ? "Writes a vault note only: pass dry_run / --dry-run to preview the exact change without touching disk; writes stay inside the vault, are atomic and refuse mtime mismatches where guarded."
          : cap.stem === "index_vault"
            ? "Writes only Flow's CLI cache, never vault notes."
            : "Read-only; writes nothing."
      }`,
    );
    lines.push("");
    lines.push(
      cap.stem === "doctor"
        ? "**Exit codes (CLI):** `0` all core checks (Flow CLI, Node, git) ok · `1` a core check failed (missing optional tools only warn) · `2` usage error."
        : "**Exit codes (CLI):** `0` success · `1` not found / validation issues found / refused write · `2` usage error.",
    );
    lines.push("");
  }
  return lines.join("\n");
}

function applyRegion(text, region) {
  const start = text.indexOf(START);
  const end = text.indexOf(END);
  if (start < 0 || end < 0 || end < start) {
    throw new Error(`${DOCS_FILE} must contain ${START} … ${END} markers`);
  }
  return `${text.slice(0, start + START.length)}\n${region}\n${text.slice(end)}`;
}

function main(argv = process.argv.slice(2)) {
  const checkOnly = argv.includes("--check");
  const fileArgIndex = argv.indexOf("--file");
  const file =
    fileArgIndex >= 0 ? path.resolve(argv[fileArgIndex + 1]) : DOCS_FILE;
  const registry = loadRegistry();
  const region = renderToolRegistryRegion(registry);
  const current = fs.readFileSync(file, "utf8");
  const next = applyRegion(current, region);
  if (checkOnly) {
    if (next !== current) {
      console.error(
        "docs/site/04.ai/02.agent-tools-and-cli.md is out of date.\n" +
          "Run `npm run generate:tool-docs` after editing src/shared/toolRegistry.ts.",
      );
      process.exit(1);
    }
    console.log("tool docs match src/shared/toolRegistry.ts.");
    return;
  }
  if (next === current) {
    console.log("tool docs already up to date.");
    return;
  }
  fs.writeFileSync(file, next);
  console.log(
    "Generated the tool registry section in 02.agent-tools-and-cli.md.",
  );
}

if (require.main === module) main();

module.exports = {
  applyRegion,
  loadRegistry,
  renderToolRegistryRegion,
  START,
  END,
};
