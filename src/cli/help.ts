/** Generated CLI help text from the canonical tool registry (spec 247). */
import {
  CAPABILITIES,
  cliCapabilities,
  cliCommandOf,
  cliFlagName,
  hintLabel,
  isWriteCapability,
  type Capability,
  type ToolGroup,
} from "../shared/toolRegistry";
import { CliUsageError } from "./errors";
import { closestMatch, suggestionSuffix } from "./didYouMean";

const GROUP_ORDER: readonly ToolGroup[] = [
  "Orient",
  "Read",
  "Graph health",
  "Write",
  "Diagrams",
  "Session",
];

const GROUP_LABELS: Record<ToolGroup, string> = {
  Orient: "Orient",
  Read: "Read",
  "Graph health": "Graph health",
  Write: "Write",
  Diagrams: "Diagrams",
  Session: "Session",
};

export const GLOBAL_FLAGS_HELP = `Global flags:
  --workspace <path>     vault root (default FLOW_WORKSPACE_PATH or cwd; not needed by validate-markdown, validate-diagram, search-icons or diagram-syntax)
  --json                 JSON output for writes, index-vault, doctor, help, version and errors; read commands always print JSON (doctor prints a table by default)
  --flag=value           pass values that start with -- (e.g. --content="-- dashed")
  --                      treat the rest of the arguments as positionals
  --help, -h             show help for the command
  --version, -V          print CLI version and build identity`;

export const EXIT_CODES_HELP = `Exit codes:
  0  success (validate-markdown/validate-diagram: no issues; doctor: all core checks ok)
  1  not found / validation issues found / refused write (JSON error on stderr); doctor core check failed (report on stdout)
  2  usage error (unknown command or flag; did-you-mean suggestion included)`;

export const RECIPES_HELP = `Workflow recipes:
  Fix broken links:      flow find-issues --kind broken_links -> flow search-docs <query> -> flow fix-broken-link --file <file> --target <old> --replacement <new> --dry-run -> apply
  Reattach orphans:      flow find-issues --kind isolated_docs --hints -> flow suggest-links <doc> -> flow add-related-link --file <doc> --target <note> --dry-run -> apply
  Clear review comments: flow review-comments (vault-wide) -> edit -> flow update-note --file <doc> --content <new> --expected-mtime <ms> -> re-run until empty`;

export const DOCS_URL =
  "https://kamransethi.github.io/Flow/docs/ai/agent-tools-and-cli";

function summaryLine(cap: Capability): string {
  return `${cliCommandOf(cap)} — ${cap.summary}`;
}

export const HELP = `flow <command> [args] [flags]

${GROUP_ORDER.map((group) => {
  const caps = cliCapabilities().filter((c) => c.group === group);
  return `${GROUP_LABELS[group]}:\n${caps
    .map((cap) => `  ${summaryLine(cap)}`)
    .join("\n")}`;
}).join("\n\n")}

Help:
  help [command] — show overall help, or one command's help (flow help --help)

${GLOBAL_FLAGS_HELP}

${EXIT_CODES_HELP}

${RECIPES_HELP}

Docs: ${DOCS_URL}
Read commands always print JSON (flow doctor prints a table by default; add --json for JSON); write commands print JSON with --json, human summary otherwise.
The CLI cache is separate from the editor's (Flow home cli-storage/).`;

function flagSpec(cap: Capability, key: string): string {
  const prop = cap.inputSchema.properties[key];
  const name = cliFlagName(cap, key);
  const takesValue =
    prop.type === "string" ||
    prop.type === "integer" ||
    prop.type === "number" ||
    prop.type === "array";
  const required = cap.inputSchema.required?.includes(key) ?? false;
  let arg = "";
  if (takesValue) {
    if (prop.enum) arg = ` <${prop.enum.join("|")}>`;
    else if (prop.type === "array")
      arg = ` <${(prop.enum ?? ["value"]).join(",")}>`;
    else if (prop.type === "string") arg = " <text>";
    else arg = " <n>";
  }
  const marker = required ? " (required)" : "";
  return `  --${name}${arg}${marker}\n      ${prop.description}`;
}

function usageLine(cap: Capability): string {
  const positionals = cap.positionals ?? [];
  const parts = [
    positionals.map((key) => {
      const required = cap.inputSchema.required?.includes(key) ?? false;
      return required ? `<${key}>` : `[${key}]`;
    }),
  ];
  const requiredFlags = (cap.inputSchema.required ?? [])
    .filter((key) => !positionals.includes(key))
    .map((key) => {
      const prop = cap.inputSchema.properties[key];
      const name = cliFlagName(cap, key);
      const takesValue = prop.type !== "boolean";
      return `--${name}${takesValue ? ` <${prop.enum ? prop.enum.join("|") : prop.type === "string" ? key : "n"}>` : ""}`;
    });
  const hasOptional =
    Object.keys(cap.inputSchema.properties).some(
      (key) =>
        key !== "workspace" && !(cap.inputSchema.required ?? []).includes(key),
    ) || (cap.cliOnlyFlags?.length ?? 0) > 0;
  const tokens = [
    `flow ${cliCommandOf(cap)}`,
    ...parts.flat(),
    ...requiredFlags,
    ...(hasOptional ? ["[options]"] : []),
  ];
  return tokens.join(" ");
}

function nextLine(cap: Capability): string | undefined {
  if (!cap.next) return undefined;
  return `Next: ${cap.next}`;
}

export function commandHelpFor(cap: Capability): string {
  const lines: string[] = [];
  lines.push(`Usage: ${usageLine(cap)}`);
  lines.push("");
  lines.push(cap.description);
  lines.push("");
  lines.push(
    `Command: flow ${cliCommandOf(cap)}  ·  Group: ${cap.group}  ·  Hints: ${hintLabel(cap)}`,
  );
  lines.push(`MCP/LM tool: flow_${cap.stem}`);
  lines.push("");
  lines.push("Flags:");
  const keys = Object.keys(cap.inputSchema.properties).filter(
    (key) => key !== "workspace",
  );
  for (const key of keys) lines.push(flagSpec(cap, key));
  for (const extra of cap.cliOnlyFlags ?? []) {
    lines.push(
      `  --${extra.name}${extra.kind === "value" ? " <path>" : ""}\n      ${extra.description}`,
    );
  }
  lines.push("");
  lines.push(GLOBAL_FLAGS_HELP);
  if (isWriteCapability(cap)) {
    lines.push("");
    lines.push(
      "Output: writes print a human summary by default; add --json for JSON. Every write accepts --dry-run to preview the exact change without touching disk.",
    );
  } else if (cap.stem === "index_vault") {
    lines.push("");
    lines.push(
      "Output: human summary by default; add --json for JSON. Writes only the CLI cache.",
    );
  } else if (cap.stem === "doctor") {
    lines.push("");
    lines.push(
      "Output: read-only human table by default; add --json for the versioned JSON report. Exit 1 only when a core check (Flow CLI, Node, git) fails; missing optional tools only warn.",
    );
  } else {
    lines.push("");
    lines.push("Output: read-only; always prints JSON.");
  }
  lines.push("");
  lines.push("Examples:");
  if (cap.example.cli) lines.push(`  ${cap.example.cli}`);
  lines.push(
    `  MCP/LM call shape: ${cap.example.call ?? `flow_${cap.stem}({})`}`,
  );
  lines.push("");
  lines.push(`Output shape: ${cap.output}`);
  lines.push("");
  lines.push(EXIT_CODES_HELP);
  const next = nextLine(cap);
  if (next) {
    lines.push("");
    lines.push(next);
  }
  return lines.join("\n");
}

const HELP_COMMAND = `Usage: flow help [command] [--json]

Show the overall command list, grouped command summaries, global flags, exit
codes and workflow recipes, or one command's full help (description, usage,
flags with defaults, examples, output shape, exit codes and next steps).
flow help --help shows this help command. With --json the output is {"help":"..."}.

Flags:
  --json   print {"help":"..."} instead of plain text

${GLOBAL_FLAGS_HELP}

${EXIT_CODES_HELP}`;

export const COMMAND_HELP: Record<string, string> = {
  ...Object.fromEntries(
    cliCapabilities().map((cap) => [cliCommandOf(cap), commandHelpFor(cap)]),
  ),
  help: HELP_COMMAND,
};

/** Per-command help generated from the registry; unknown topics are usage errors. */
export function commandHelp(topic: string): string | undefined {
  return COMMAND_HELP[topic];
}

export function helpForTopic(topic: string): string {
  const text = commandHelp(topic);
  if (!text) {
    const commands = [...Object.keys(COMMAND_HELP)];
    throw new CliUsageError(
      `Unknown command "${topic}".${suggestionFor(topic, commands)} Run flow help.`,
    );
  }
  return text;
}

function suggestionFor(input: string, candidates: string[]): string {
  return suggestionSuffix(closestMatch(input, candidates));
}

/** Exposed for parity/docs tests: registry stems mapped to CLI commands. */
export const CLI_COMMAND_STEMS = Object.fromEntries(
  cliCapabilities().map((cap) => [cliCommandOf(cap), cap.stem]),
) as Record<string, string>;

export const CLI_COMMANDS = Object.keys(COMMAND_HELP);

/** Every flag documented for one command (schema flags + CLI-only + global). */
export function validFlagsFor(command: string): string[] {
  const cap = (CAPABILITIES as readonly Capability[]).find(
    (c) => c.cli && cliCommandOf(c) === command,
  );
  if (!cap) return ["workspace", "json", "help", "version"];
  return [
    "workspace",
    "json",
    "help",
    "version",
    ...Object.keys(cap.inputSchema.properties).map((key) =>
      cliFlagName(cap, key),
    ),
    ...(cap.cliOnlyFlags ?? []).map((f) => f.name),
  ];
}

export const ALL_CLI_COMMANDS = [...CLI_COMMANDS, "help"];
export const ALL_STEMS = new Set(CAPABILITIES.map((c) => c.stem));
