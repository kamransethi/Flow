/**
 * CLI program adapter (ADR 0022, spec 247): argv -> shared vault engine ->
 * stdout/stderr + exit code. Command names, flags, help and inputs are derived
 * from the canonical tool registry; handlers stay thin over src/core/graph.
 */

import * as fs from "fs";
import * as path from "path";
import {
  findDocs,
  findIssues,
  getBlastRadius,
  getDocWithContent,
  getLinkSuggestions,
  getNeighbourhood,
  getVaultStats,
  listDocs,
  queryReviewComments,
} from "../core/graph";
import { getCliStorageRoot } from "../core/graph/storagePaths";
import {
  linkNote,
  resolveNoteDocumentPath,
  runWriteTool,
  type WriteToolOptions,
} from "../core/graph/writeTools";
import {
  appendNoteContent,
  updateNoteContent,
} from "../core/graph/noteContent";
import { loadMermaidParser, type MermaidParser } from "../core/graph/diagrams";
import { loadOfkEngine, type OfkEngine } from "../core/graph/ofkEngine";
import { checkDiagram } from "../core/graph/diagrams";
import { getDiagramSyntax } from "../core/graph/ofkDiagrams";
import { findDiagramIssues, getDiagram } from "../core/graph/queries/diagrams";
import {
  CLI_SYNTAX_HELP,
  checkCliDiagram,
  getCliDiagram,
} from "../core/graph/cliDiagramChecks";
import { validateMarkdownWithDiagrams } from "../core/graph/validateMarkdown";
import { iconIndexPath, loadIconCatalogSync } from "../shared/iconCatalog";
import { iconSearchPaths, searchIcons } from "../core/graph/iconSearch";
import {
  cliDiagramFormatForFilePath,
  isCliDiagramFormatId,
} from "../shared/diagramFormats";
import {
  cliCapabilities,
  cliCommandOf,
  cliFlagName,
  type Capability,
  type ToolProperty,
} from "../shared/toolRegistry";
import { closestMatch, suggestionSuffix } from "./didYouMean";
import { CliUsageError } from "./errors";
import { commandHelp, COMMAND_HELP, HELP, helpForTopic } from "./help";
import { parseArgv, type ParsedArgs } from "./parseArgs";
import { CLI_BUILD, CLI_VERSION, formatCliVersion } from "./version";
import { ensureIndexed, readVaultState } from "./vaultCache";
import { resolveCliAssets } from "./assets";
import {
  readChromePathSetting,
  readWorkspaceSettings,
  resolveWorkspace,
  type CliSettings,
} from "./workspace";
import { isLikelyVaultRoot } from "../core/graph/vaultDetection";
import {
  buildDoctorReport,
  formatDoctorReport,
} from "../core/graph/doctorReport";

export interface CliIo {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  cwd: string;
  env: NodeJS.ProcessEnv;
  storageRoot?: string;
  readStdin?: () => Promise<string>;
}

const CLI_CAPS = cliCapabilities();
const CAP_BY_COMMAND = new Map(CLI_CAPS.map((cap) => [cliCommandOf(cap), cap]));
const ALL_COMMANDS = [...Object.keys(COMMAND_HELP)];

const WORKSPACE_FREE = new Set(
  CLI_CAPS.filter((cap) => !("workspace" in cap.inputSchema.properties)).map(
    cliCommandOf,
  ),
);

function unknownCommandMessage(command: string): string {
  const suggestion = closestMatch(command, ALL_COMMANDS);
  return `Unknown command "${command}".${suggestionSuffix(suggestion)} Run flow help.`;
}

function commandUsage(command: string): string | undefined {
  return commandHelp(command)?.split("\n")[0]?.trim();
}

function validateCommandFlags(parsed: ParsedArgs, command: string): void {
  const cap = CAP_BY_COMMAND.get(command);
  if (!cap) {
    if (command === "help") return;
    throw new CliUsageError(unknownCommandMessage(command));
  }
  const allowed = new Set(["workspace", "json", "help", "version"]);
  for (const key of Object.keys(cap.inputSchema.properties)) {
    allowed.add(cliFlagName(cap, key));
  }
  for (const extra of cap.cliOnlyFlags ?? []) allowed.add(extra.name);
  for (const key of Object.keys(parsed.flags)) {
    if (allowed.has(key)) continue;
    const suggestion = closestMatch(key, [...allowed]);
    const usage = commandUsage(command);
    throw new CliUsageError(
      `Unknown flag "--${key}" for "${command}".${suggestionSuffix(
        suggestion ? `--${suggestion}` : undefined,
      )}${usage ? ` ${usage}.` : ""} Run flow help ${command}.`,
    );
  }
}

const flagString = (parsed: ParsedArgs, key: string): string | undefined => {
  const value = parsed.flags[key];
  return typeof value === "string" ? value : undefined;
};

function intFromFlag(flag: string, raw: unknown, prop: ToolProperty): number {
  const text = String(raw);
  const n = /^-?\d+$/.test(text) ? Number(text) : NaN;
  if (!Number.isSafeInteger(n)) {
    throw new CliUsageError(`--${flag} must be an integer.`);
  }
  const min =
    prop.exclusiveMinimum !== undefined
      ? prop.exclusiveMinimum + 1
      : prop.minimum;
  const max = prop.maximum;
  if ((min !== undefined && n < min) || (max !== undefined && n > max)) {
    const range =
      min !== undefined && max !== undefined
        ? `between ${min} and ${max}`
        : min !== undefined
          ? `at least ${min}`
          : `at most ${max}`;
    throw new CliUsageError(`--${flag} must be an integer ${range}.`);
  }
  return n;
}

function numberFromFlag(
  flag: string,
  raw: unknown,
  prop: ToolProperty,
): number {
  const n = Number(raw);
  if (!Number.isFinite(n))
    throw new CliUsageError(`--${flag} must be a number.`);
  if (prop.minimum !== undefined && n < prop.minimum) {
    throw new CliUsageError(`--${flag} must be at least ${prop.minimum}.`);
  }
  return n;
}

async function readStdinText(io: CliIo): Promise<string> {
  if (!io.readStdin) throw new Error("--stdin is not available.");
  return await io.readStdin();
}

function readFileText(baseDir: string, file: string, flag: string): string {
  try {
    return fs.readFileSync(path.resolve(baseDir, file), "utf8");
  } catch (err) {
    throw new Error(
      `cannot read --${flag} ${file}: ${err instanceof Error ? err.message : String(err)}`,
      { cause: err },
    );
  }
}

/** Map parsed CLI flags/positionals to the capability's registry input object. */
async function buildInput(
  cap: Capability,
  parsed: ParsedArgs,
  io: CliIo,
  baseDir: string,
): Promise<Record<string, unknown>> {
  const input: Record<string, unknown> = {};
  const positionals = cap.positionals ?? [];
  for (let i = 0; i < positionals.length; i++) {
    const value = parsed.pos[i + 1];
    if (value !== undefined) input[positionals[i]] = value;
  }
  for (const [key, prop] of Object.entries(cap.inputSchema.properties)) {
    if (key === "workspace") continue;
    const flag = cliFlagName(cap, key);
    const raw = parsed.flags[flag];
    if (raw === undefined) continue;
    if (prop.type === "boolean") {
      input[key] = raw === true;
    } else if (prop.type === "integer") {
      input[key] = intFromFlag(flag, raw, prop);
    } else if (prop.type === "number") {
      input[key] = numberFromFlag(flag, raw, prop);
    } else if (prop.type === "array") {
      const values = String(raw)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (prop.enum && values.some((v) => !prop.enum?.includes(v))) {
        throw new CliUsageError(
          `Unknown value in --${flag}: use ${prop.enum.join(", ")}.`,
        );
      }
      input[key] = values;
    } else {
      const value = String(raw);
      if (prop.enum && !prop.enum.includes(value)) {
        throw new CliUsageError(
          `Unknown ${key} "${value}". Use one of: ${prop.enum.join(", ")}.`,
        );
      }
      input[key] = value;
    }
  }
  // CLI-only content channels.
  const extraNames = new Set((cap.cliOnlyFlags ?? []).map((f) => f.name));
  if (
    (extraNames.has("from-file") || extraNames.has("stdin")) &&
    cap.stem !== "validate_markdown"
  ) {
    const contentFlag = input.content;
    const fromFile = flagString(parsed, "from-file");
    const stdin = parsed.flags.stdin === true;
    const chosen = [
      contentFlag !== undefined,
      fromFile !== undefined,
      stdin,
    ].filter(Boolean).length;
    if (chosen > 1) {
      throw new CliUsageError(
        "pass exactly one of --content <text>, --from-file <path> or --stdin.",
      );
    }
    if (fromFile !== undefined) {
      input.content = readFileText(baseDir, fromFile, "from-file");
    } else if (stdin) {
      input.content = await readStdinText(io);
    }
  }
  if (cap.stem === "validate_markdown") {
    const content = input.content;
    const file = flagString(parsed, "file");
    const stdin = parsed.flags.stdin === true;
    const chosen = [content !== undefined, file !== undefined, stdin].filter(
      Boolean,
    ).length;
    if (chosen > 1) {
      throw new CliUsageError(
        "pass exactly one of --content <text>, --file <path> or --stdin.",
      );
    }
    if (file !== undefined) {
      input.content = readFileText(io.cwd, file, "file");
    } else if (stdin) {
      input.content = await readStdinText(io);
    }
  }
  if (cap.stem === "validate_diagram") {
    const file = flagString(parsed, "file");
    if (file !== undefined) {
      if (input.source !== undefined) {
        throw new CliUsageError(
          "pass either --source <text> or --file <path>, not both.",
        );
      }
      input.source = readFileText(io.cwd, file, "file");
    }
  }
  for (const key of cap.inputSchema.required ?? []) {
    const value = input[key];
    if (value === undefined || value === "") {
      throw new CliUsageError(
        `Missing required input "${key}" for "flow ${cliCommandOf(cap)}". ${commandUsage(cliCommandOf(cap)) ?? ""}`.trim(),
      );
    }
  }
  return input;
}

function printResult(
  parsed: ParsedArgs,
  io: CliIo,
  result: unknown,
  summary?: string,
): void {
  if (parsed.json || summary === undefined) {
    io.stdout(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    io.stdout(`${summary}\n`);
  }
}

function isMissingResult(result: unknown): boolean {
  return (
    typeof result === "object" &&
    result !== null &&
    (result as Record<string, unknown>).found === false
  );
}

interface DiagramRuntime {
  parser: MermaidParser;
  ofk: OfkEngine;
}

function diagramRuntime(): DiagramRuntime {
  const assets = resolveCliAssets();
  return {
    parser: loadMermaidParser(assets.bundleDir),
    ofk: loadOfkEngine(assets.bundleDir),
  };
}

function printHelp(parsed: ParsedArgs, io: CliIo): void {
  const command = parsed.pos[0] ?? "help";
  let topic: string | undefined;
  if (command === "help") {
    if (parsed.pos.length > 2) {
      throw new CliUsageError(
        "help accepts one command name. Usage: flow help [command].",
      );
    }
    const arg = parsed.pos[1];
    if (arg) topic = arg;
    else if (parsed.flags.help === true && parsed.pos[0] === "help") {
      topic = "help";
    }
  } else {
    topic = command;
  }
  const text = topic ? helpForTopic(topic) : HELP;
  if (parsed.json) io.stdout(`${JSON.stringify({ help: text }, null, 2)}\n`);
  else io.stdout(`${text}\n`);
}

async function runCapability(
  cap: Capability,
  parsed: ParsedArgs,
  io: CliIo,
  workspace: string,
  settings: CliSettings,
  storageRoot: string,
): Promise<number> {
  const command = cliCommandOf(cap);
  const baseDir = workspace || io.cwd;
  const input = await buildInput(cap, parsed, io, baseDir);
  const dryRun = input.dry_run === true;
  const refresh = () => ensureIndexed(workspace, settings, storageRoot);
  const load = () => readVaultState(workspace, storageRoot);
  const args = { ...input, ...(workspace ? { workspace } : {}) };

  if (cap.stem === "mcp_server") {
    throw new CliUsageError(
      "flow mcp is the stdio MCP server entry point; run it directly or from an MCP client config.",
    );
  }
  if (cap.stem === "index_vault") {
    const reindexed = await ensureIndexed(workspace, settings, storageRoot, {
      force: input.force === true,
    });
    const { graph } = load();
    const result = {
      workspace,
      documents: graph.meta.documentCount,
      links: graph.meta.linkCount,
      brokenLinks: graph.meta.brokenLinkCount,
      orphans: graph.meta.orphanCount,
      generated: graph.meta.generated,
      reindexed,
    };
    printResult(
      parsed,
      io,
      result,
      reindexed
        ? `Indexed ${result.documents} documents (${result.links} links, ${result.brokenLinks} broken, ${result.orphans} orphans).`
        : `Index up to date: ${result.documents} documents (${result.links} links, ${result.brokenLinks} broken, ${result.orphans} orphans).`,
    );
    return 0;
  }

  if (cap.stem === "validate_markdown") {
    const assets = resolveCliAssets();
    const iconCatalog = loadIconCatalogSync(iconIndexPath(assets.distDir));
    const runtime = diagramRuntime();
    const result = await validateMarkdownWithDiagrams(
      String(input.content),
      iconCatalog,
      runtime.parser,
      runtime.ofk,
    );
    printResult(parsed, io, result);
    return result.issues.length > 0 ? 1 : 0;
  }
  if (cap.stem === "validate_diagram") {
    const kind = String(input.kind);
    const source = String(input.source);
    const runtime = diagramRuntime();
    const result = isCliDiagramFormatId(kind)
      ? await checkCliDiagram(kind, source)
      : await checkDiagram(kind, source, runtime.parser, runtime.ofk);
    printResult(parsed, io, result);
    return result.valid ? 0 : 1;
  }
  if (cap.stem === "doctor") {
    const explicitWorkspace =
      typeof parsed.flags.workspace === "string"
        ? parsed.flags.workspace
        : undefined;
    const workspaceDir = path.resolve(
      io.cwd,
      explicitWorkspace || io.env.FLOW_WORKSPACE_PATH || io.cwd,
    );
    const report = await buildDoctorReport({
      cliVersion: CLI_VERSION,
      cliBuild: CLI_BUILD,
      cwd: io.cwd,
      env: io.env,
      explicitWorkspace,
      chromeConfiguredPath: readChromePathSetting(workspaceDir),
    });
    if (parsed.json) io.stdout(`${JSON.stringify(report, null, 2)}\n`);
    else io.stdout(`${formatDoctorReport(report)}\n`);
    return report.exitCode;
  }
  if (cap.stem === "search_icons") {
    const assets = resolveCliAssets();
    const result = searchIcons(input, iconSearchPaths(assets.distDir));
    printResult(parsed, io, result);
    return 0;
  }
  if (cap.stem === "diagram_syntax") {
    const kind = String(input.kind);
    if (isCliDiagramFormatId(kind)) {
      printResult(parsed, io, {
        kind,
        family: typeof input.family === "string" ? input.family : null,
        text: CLI_SYNTAX_HELP[kind],
      });
      return 0;
    }
    printResult(
      parsed,
      io,
      await getDiagramSyntax(input, diagramRuntime().ofk),
    );
    return 0;
  }

  await refresh();

  if (cap.stem === "vault_overview") {
    const { graph } = load();
    printResult(parsed, io, getVaultStats(graph, args));
    return 0;
  }
  if (cap.stem === "search_docs") {
    const { graph, bodies } = load();
    const result = findDocs(graph, bodies, args) as { note?: string };
    if (result.note) {
      result.note =
        'Full-text search is off. Set "flow.indexer.fullTextSearch": true in .vscode/settings.json and reindex to search inside files.';
    }
    printResult(parsed, io, result);
    return 0;
  }
  if (cap.stem === "list_docs") {
    if (input.value !== undefined && input.property === undefined) {
      throw new CliUsageError("list-docs --value requires --property.");
    }
    const { graph } = load();
    printResult(parsed, io, listDocs(graph, args));
    return 0;
  }
  if (cap.stem === "get_doc") {
    const { graph, bodies } = load();
    const result = getDocWithContent(graph, workspace, args, bodies);
    printResult(parsed, io, result);
    return isMissingResult(result) ? 1 : 0;
  }
  if (cap.stem === "review_comments") {
    const { graph } = load();
    const result = queryReviewComments(graph, {
      doc: typeof input.doc === "string" ? input.doc : undefined,
      workspace,
      limit: typeof input.limit === "number" ? input.limit : 50,
      offset: typeof input.offset === "number" ? input.offset : 0,
    });
    printResult(parsed, io, result);
    return isMissingResult(result) ? 1 : 0;
  }
  if (cap.stem === "neighbourhood") {
    const { graph } = load();
    const result = getNeighbourhood(graph, args);
    printResult(parsed, io, result);
    return isMissingResult(result) ? 1 : 0;
  }
  if (cap.stem === "blast_radius") {
    const { graph } = load();
    const result = getBlastRadius(graph, args);
    printResult(parsed, io, result);
    return isMissingResult(result) ? 1 : 0;
  }
  if (cap.stem === "suggest_links") {
    const { graph } = load();
    const result = getLinkSuggestions(graph, args);
    printResult(parsed, io, result);
    return isMissingResult(result) ? 1 : 0;
  }
  if (cap.stem === "find_issues") {
    const { graph } = load();
    const limit = typeof input.limit === "number" ? input.limit : undefined;
    const result = await findIssues(graph, args, async (diagramLimit) => {
      const runtime = diagramRuntime();
      return findDiagramIssues(
        graph,
        workspace,
        runtime.parser,
        diagramLimit ?? limit,
        runtime.ofk,
      );
    });
    printResult(parsed, io, result);
    return 0;
  }

  const runWrite = async (
    toolName:
      | "flow_fix_broken_link"
      | "flow_add_tag"
      | "flow_set_property"
      | "flow_create_note",
    writeInput: Record<string, unknown>,
  ): Promise<number> => {
    const prepared = { ...writeInput };
    delete prepared.dry_run;
    delete prepared.workspace;
    if (typeof prepared.file === "string") {
      prepared.file = resolveNoteDocumentPath(
        load().graph,
        workspace,
        prepared.file,
        "file",
      );
    }
    if (
      toolName === "flow_create_note" &&
      typeof prepared.template === "string"
    ) {
      prepared.template = resolveNoteDocumentPath(
        load().graph,
        workspace,
        prepared.template,
        "template",
      );
    }
    const options: WriteToolOptions = { dryRun };
    const result = runWriteTool(
      toolName,
      workspace,
      prepared,
      settings.linkGuardianIgnore,
      options,
    );
    if (!dryRun) await refresh();
    printResult(parsed, io, result, result.summary);
    return 0;
  };

  if (cap.stem === "fix_broken_link") {
    return runWrite("flow_fix_broken_link", input);
  }
  if (cap.stem === "add_tag") return runWrite("flow_add_tag", input);
  if (cap.stem === "set_property") return runWrite("flow_set_property", input);
  if (cap.stem === "create_note") {
    return runWrite("flow_create_note", input);
  }
  if (cap.stem === "add_related_link") {
    const { graph } = load();
    const result = linkNote(
      workspace,
      graph,
      {
        source: input.file,
        target: input.target,
        alias: input.alias,
        heading: input.heading,
      },
      { dryRun },
    );
    if (!dryRun && result.changed) await refresh();
    printResult(parsed, io, result, result.summary);
    return 0;
  }
  if (cap.stem === "update_note" || cap.stem === "append_note") {
    const { graph } = load();
    const file = resolveNoteDocumentPath(graph, workspace, input.file, "note");
    const writeInput: Record<string, unknown> = {
      file,
      content: input.content,
    };
    if (input.expected_mtime !== undefined)
      writeInput.expected_mtime = input.expected_mtime;
    const result =
      cap.stem === "update_note"
        ? updateNoteContent(workspace, writeInput, { dryRun })
        : appendNoteContent(workspace, writeInput, { dryRun });
    if (!dryRun && result.changed) await refresh();
    printResult(parsed, io, result, result.summary);
    return 0;
  }
  if (cap.stem === "get_diagram") {
    const rel = String(input.path);
    const kind = typeof input.kind === "string" ? input.kind : "";
    const cliFormat =
      isCliDiagramFormatId(kind) ||
      (kind === "" && cliDiagramFormatForFilePath(rel));
    const result = cliFormat
      ? await getCliDiagram(workspace, input)
      : await getDiagram(workspace, input, diagramRuntime().ofk);
    printResult(parsed, io, result);
    return 0;
  }
  throw new CliUsageError(unknownCommandMessage(command));
}

export async function runCli(argv: string[], io: CliIo): Promise<number> {
  const jsonRequested = argv.includes("--json");
  let parsed: ParsedArgs | undefined;
  try {
    parsed = parseArgv(argv);
    const command = parsed.pos[0] ?? "help";
    validateCommandFlags(parsed, command);
    if (parsed.flags.version === true) {
      if (parsed.json) {
        io.stdout(
          `${JSON.stringify({ version: CLI_VERSION, build: CLI_BUILD }, null, 2)}\n`,
        );
      } else {
        io.stdout(`${formatCliVersion()}\n`);
      }
      return 0;
    }
    if (parsed.flags.help === true || command === "help") {
      printHelp(parsed, io);
      return 0;
    }
    const cap = CAP_BY_COMMAND.get(command);
    if (!cap) throw new CliUsageError(unknownCommandMessage(command));
    const positionals = cap.positionals ?? [];
    if (parsed.pos.length - 1 > positionals.length) {
      const usage = commandUsage(command);
      throw new CliUsageError(
        `Too many arguments for "${command}".${usage ? ` ${usage}.` : ""} Run flow help ${command}.`,
      );
    }
    let workspace = "";
    let settings: CliSettings = {
      indexedFileTypesRaw: "",
      indexedFileTypes: [],
      skipHiddenFolders: true,
      fullTextSearch: true,
      linkGuardianIgnore: "",
    };
    if (!WORKSPACE_FREE.has(command)) {
      const resolved = resolveWorkspace(parsed.flags.workspace, io.cwd, io.env);
      workspace = resolved.path;
      settings = readWorkspaceSettings(resolved.path, (message) =>
        io.stderr(`Warning: ${message}\n`),
      );
      if (resolved.implicit && !isLikelyVaultRoot(resolved.path, settings)) {
        throw new Error(
          `Not a Flow vault: no indexed files, .vscode, .flow or .git in ${resolved.path}. Pass --workspace <path> or run from a vault root.`,
        );
      }
    }
    const storageRoot = io.storageRoot ?? getCliStorageRoot();
    return await runCapability(
      cap,
      parsed,
      io,
      workspace,
      settings,
      storageRoot,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const json = parsed?.json ?? jsonRequested;
    if (json) {
      io.stderr(`${JSON.stringify({ error: message }, null, 2)}\n`);
    } else {
      io.stderr(`Error: ${message}\n`);
    }
    return err instanceof CliUsageError ? 2 : 1;
  }
}
