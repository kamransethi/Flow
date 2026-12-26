/**
 * CLI program adapter (ADR 0022): argv -> shared vault engine -> stdout/stderr
 * + exit code. Every vault behavior lives in src/core/graph; this file only
 * resolves the workspace, chooses commands and formats results.
 */

import {
  findDocs,
  findIssues,
  findUnlinkedDocs,
  getBlastRadius,
  getDoc,
  getLinkSuggestions,
  getNeighbourhood,
  getVaultStats,
  listDocs,
  queryReviewComments,
} from "../core/graph";
import { getCliStorageRoot } from "../core/graph/storagePaths";
import * as fs from "fs";
import * as path from "path";
import {
  linkNote,
  resolveInsideWorkspace,
  resolveNoteDocumentPath,
  runWriteTool,
  type WriteToolName,
  type WriteToolOptions,
} from "../core/graph/writeTools";
import {
  appendNoteContent,
  createNoteWithContent,
  updateNoteContent,
} from "../core/graph/noteContent";
import { closestMatch, suggestionSuffix } from "./didYouMean";
import { commandHelp, COMMAND_HELP, HELP } from "./help";
import { parseArgv, type ParsedArgs } from "./parseArgs";
import { CLI_BUILD, CLI_VERSION, formatCliVersion } from "./version";
import { ensureIndexed, readVaultState } from "./vaultCache";
import {
  isLikelyVaultRoot,
  readWorkspaceSettings,
  resolveWorkspace,
  type CliSettings,
} from "./workspace";

export interface CliIo {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  cwd: string;
  env: NodeJS.ProcessEnv;
  /** Tests inject a temp cache; production uses getCliStorageRoot(). */
  storageRoot?: string;
  /** Reads stdin for `--stdin`; tests inject a string source. */
  readStdin?: () => Promise<string>;
}

interface CommandFlags {
  values: readonly string[];
  booleans: readonly string[];
}

const COMMAND_FLAGS: Record<string, CommandFlags> = {
  help: { values: [], booleans: [] },
  index: { values: [], booleans: ["force"] },
  overview: { values: ["include"], booleans: ["tags"] },
  list: {
    values: ["tag", "property", "value", "limit", "offset"],
    booleans: [],
  },
  search: { values: ["query", "limit", "offset"], booleans: [] },
  doc: { values: [], booleans: [] },
  comments: { values: ["limit", "offset"], booleans: [] },
  neighbourhood: { values: ["depth", "limit", "offset"], booleans: [] },
  neighbors: { values: ["depth", "limit", "offset"], booleans: [] },
  blast: { values: ["depth", "limit", "offset"], booleans: [] },
  issues: {
    values: ["kind", "limit", "offset"],
    booleans: ["hints"],
  },
  orphans: { values: ["limit", "offset"], booleans: ["hints"] },
  unlinked: { values: ["limit", "offset"], booleans: [] },
  suggest: { values: ["limit", "offset"], booleans: [] },
  "fix-link": { values: [], booleans: ["dry-run"] },
  "add-tag": { values: [], booleans: ["dry-run"] },
  "set-property": { values: [], booleans: ["dry-run"] },
  "new-note": {
    values: ["title", "template", "content", "from-file", "type"],
    booleans: ["dry-run", "stdin"],
  },
  "update-note": {
    values: ["content", "from-file", "expected-mtime"],
    booleans: ["dry-run", "stdin"],
  },
  "append-note": {
    values: ["content", "from-file", "expected-mtime"],
    booleans: ["dry-run", "stdin"],
  },
  link: { values: ["alias", "heading"], booleans: ["dry-run"] },
};

const MAX_ARGS_AFTER_COMMAND: Record<string, number> = {
  index: 0,
  overview: 0,
  list: 0,
  search: 1,
  doc: 1,
  comments: 1,
  neighbourhood: 1,
  neighbors: 1,
  blast: 1,
  issues: 1,
  orphans: 0,
  unlinked: 0,
  suggest: 1,
  "fix-link": 3,
  "add-tag": 2,
  "set-property": 3,
  "new-note": 1,
  "update-note": 1,
  "append-note": 1,
  link: 2,
};

function unknownCommandMessage(command: string): string {
  const commands = new Set([
    ...Object.keys(COMMAND_FLAGS),
    ...Object.keys(COMMAND_HELP),
  ]);
  const suggestion = closestMatch(command, commands);
  return `Unknown command "${command}".${suggestionSuffix(suggestion)} Run flow help.`;
}

function commandUsage(command: string): string | undefined {
  const text = commandHelp(command);
  return text?.split("\n")[0]?.trim();
}

function validateCommandFlags(parsed: ParsedArgs, command: string): void {
  const spec = COMMAND_FLAGS[command];
  if (!spec) {
    throw new Error(unknownCommandMessage(command));
  }
  for (const key of Object.keys(parsed.flags)) {
    if (key === "workspace" || key === "help" || key === "version") continue;
    if (spec.values.includes(key) || spec.booleans.includes(key)) continue;
    const suggestion = closestMatch(key, [...spec.values, ...spec.booleans]);
    const usage = commandUsage(command);
    throw new Error(
      `Unknown flag "--${key}" for "${command}".${suggestionSuffix(
        suggestion ? `--${suggestion}` : undefined,
      )}${usage ? ` Usage: ${usage}.` : ""} Run flow help ${command}.`,
    );
  }
}

const flagString = (parsed: ParsedArgs, key: string): string | undefined => {
  const value = parsed.flags[key];
  return typeof value === "string" ? value : undefined;
};

function intFlag(
  parsed: ParsedArgs,
  key: string,
  fallback: number,
  bounds: { min?: number; max?: number } = {},
): number {
  const raw = parsed.flags[key];
  if (raw === undefined) return fallback;
  const min = bounds.min ?? 1;
  const max = bounds.max;
  const text = String(raw);
  const n = /^\d+$/.test(text) ? Number(text) : NaN;
  if (!Number.isSafeInteger(n) || n < min || (max !== undefined && n > max)) {
    const range =
      max !== undefined
        ? `an integer between ${min} and ${max}`
        : min === 0
          ? "a non-negative integer"
          : "a positive integer";
    throw new Error(`--${key} must be ${range}.`);
  }
  return n;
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

function attachDocContent(workspace: string, result: unknown): unknown {
  if (typeof result !== "object" || result === null) return result;
  const record = result as Record<string, unknown>;
  if (record.found !== true) return result;
  const doc = record.document as { path?: unknown } | undefined;
  if (!doc || typeof doc.path !== "string") return result;
  try {
    const abs = resolveInsideWorkspace(workspace, doc.path, "doc");
    const stat = fs.statSync(abs);
    if (!stat.isFile()) return result;
    return {
      ...record,
      content: fs.readFileSync(abs, "utf8"),
      mtimeMs: stat.mtimeMs,
    };
  } catch {
    return result;
  }
}

async function readWriteContent(
  parsed: ParsedArgs,
  io: CliIo,
  workspace: string,
): Promise<string> {
  const contentFlag = flagString(parsed, "content");
  const fromFile = flagString(parsed, "from-file");
  const stdin = parsed.flags.stdin === true;
  const chosen = [
    contentFlag !== undefined,
    fromFile !== undefined,
    stdin,
  ].filter(Boolean).length;
  if (chosen !== 1) {
    throw new Error(
      "pass exactly one of --content <text>, --from-file <path> or --stdin.",
    );
  }
  if (contentFlag !== undefined) return contentFlag;
  if (fromFile !== undefined) {
    try {
      return fs.readFileSync(path.resolve(workspace, fromFile), "utf8");
    } catch (err) {
      throw new Error(
        `cannot read --from-file ${fromFile}: ${err instanceof Error ? err.message : String(err)}`,
        { cause: err },
      );
    }
  }
  if (!io.readStdin) throw new Error("--stdin is not available.");
  return await io.readStdin();
}

function printHelp(parsed: ParsedArgs, command: string, io: CliIo): void {
  const explicitHelp = parsed.pos[0] === "help";
  const topic =
    command === "help"
      ? explicitHelp
        ? parsed.flags.help === true
          ? (parsed.pos[1] ?? "help")
          : parsed.pos[1]
        : undefined
      : parsed.pos[0];
  const maxPositionals = command === "help" ? 2 : 1;
  if (parsed.pos.length > maxPositionals) {
    throw new Error(
      "help accepts one command name. Usage: flow help [command].",
    );
  }
  const text = topic ? commandHelp(topic) : HELP;
  if (!text) {
    throw new Error(unknownCommandMessage(topic ?? ""));
  }
  if (parsed.json) io.stdout(`${JSON.stringify({ help: text }, null, 2)}\n`);
  else io.stdout(`${text}\n`);
}

async function runCommand(
  parsed: ParsedArgs,
  io: CliIo,
  workspace: string,
  settings: CliSettings,
  storageRoot: string,
): Promise<number> {
  const command = parsed.pos[0] ?? "help";
  const maxArgs = MAX_ARGS_AFTER_COMMAND[command];
  if (maxArgs !== undefined && parsed.pos.length - 1 > maxArgs) {
    const usage = commandUsage(command);
    throw new Error(
      `Too many arguments for "${command}".${usage ? ` Usage: ${usage}.` : ""} Run flow help ${command}.`,
    );
  }
  const refresh = () => ensureIndexed(workspace, settings, storageRoot);
  const load = () => readVaultState(workspace, storageRoot);
  const dryRun = parsed.flags["dry-run"] === true;

  if (command === "index") {
    const reindexed = await ensureIndexed(workspace, settings, storageRoot, {
      force: parsed.flags.force === true,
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

  await refresh();

  if (command === "overview") {
    const { graph } = load();
    const input: Record<string, unknown> = {};
    if (parsed.flags.tags === true || parsed.flags.include === "all") {
      input.include = ["tags", "properties"];
    } else if (typeof parsed.flags.include === "string") {
      input.include = String(parsed.flags.include)
        .split(",")
        .map((s) => s.trim());
    }
    printResult(parsed, io, getVaultStats(graph, input));
    return 0;
  }

  if (command === "list") {
    const property = flagString(parsed, "property");
    const value = flagString(parsed, "value");
    if (value !== undefined && property === undefined) {
      throw new Error("list --value requires --property.");
    }
    const { graph } = load();
    printResult(
      parsed,
      io,
      listDocs(graph, {
        tag: flagString(parsed, "tag"),
        property,
        value,
        limit: intFlag(parsed, "limit", 50),
        offset: intFlag(parsed, "offset", 0, { min: 0 }),
      }),
    );
    return 0;
  }

  if (command === "search") {
    const query = parsed.pos[1] ?? flagString(parsed, "query") ?? "";
    if (!query.trim()) throw new Error("search needs a query");
    const { graph, bodies } = load();
    const result = findDocs(graph, bodies, {
      query,
      limit: intFlag(parsed, "limit", 20),
      offset: intFlag(parsed, "offset", 0, { min: 0 }),
    }) as { note?: string };
    if (result.note) {
      result.note =
        'Full-text search is off. Set "flow.indexer.fullTextSearch": true in .vscode/settings.json and reindex to search inside files.';
    }
    printResult(parsed, io, result);
    return 0;
  }

  if (command === "doc") {
    const doc = parsed.pos[1];
    if (!doc) throw new Error("doc needs a note path or name");
    const { graph, bodies } = load();
    const result = attachDocContent(
      workspace,
      getDoc(graph, { doc, workspace }, bodies),
    );
    printResult(parsed, io, result);
    return isMissingResult(result) ? 1 : 0;
  }

  if (command === "comments") {
    const doc = parsed.pos[1];
    if (!doc) throw new Error("comments needs a note path or name");
    const { graph } = load();
    const result = queryReviewComments(graph, {
      doc,
      workspace,
      limit: intFlag(parsed, "limit", 50),
      offset: intFlag(parsed, "offset", 0, { min: 0 }),
    });
    printResult(parsed, io, result);
    return isMissingResult(result) ? 1 : 0;
  }

  if (command === "neighbourhood" || command === "neighbors") {
    const doc = parsed.pos[1];
    if (!doc) throw new Error(`${command} needs a note`);
    const { graph } = load();
    const result = getNeighbourhood(graph, {
      doc,
      workspace,
      depth: intFlag(parsed, "depth", 1, { min: 1, max: 3 }),
      limit: intFlag(parsed, "limit", 50),
      offset: intFlag(parsed, "offset", 0, { min: 0 }),
    });
    printResult(parsed, io, result);
    return isMissingResult(result) ? 1 : 0;
  }

  if (command === "blast") {
    const doc = parsed.pos[1];
    if (!doc) throw new Error("blast needs a note");
    const { graph } = load();
    const result = getBlastRadius(graph, {
      doc,
      workspace,
      depth: intFlag(parsed, "depth", 2, { min: 1, max: 3 }),
      limit: intFlag(parsed, "limit", 50),
      offset: intFlag(parsed, "offset", 0, { min: 0 }),
    });
    printResult(parsed, io, result);
    return isMissingResult(result) ? 1 : 0;
  }

  if (command === "issues" || command === "orphans") {
    const kind =
      command === "orphans"
        ? "isolated_docs"
        : (parsed.pos[1] ?? flagString(parsed, "kind") ?? "broken_links");
    if (kind === "diagrams") {
      throw new Error("diagrams issues are not available in the CLI yet");
    }
    if (kind !== "broken_links" && kind !== "isolated_docs") {
      throw new Error(
        `Unknown kind "${kind}". Use one of: broken_links, isolated_docs.`,
      );
    }
    const { graph } = load();
    const result = await findIssues(graph, {
      kind,
      limit: intFlag(parsed, "limit", 200),
      offset: intFlag(parsed, "offset", 0, { min: 0 }),
      include_similarity_hints: parsed.flags.hints === true,
      workspace,
    });
    printResult(parsed, io, result);
    return 0;
  }

  if (command === "unlinked") {
    const { graph } = load();
    printResult(
      parsed,
      io,
      findUnlinkedDocs(graph, {
        limit: intFlag(parsed, "limit", 200),
        offset: intFlag(parsed, "offset", 0, { min: 0 }),
      }),
    );
    return 0;
  }

  if (command === "suggest") {
    const doc = parsed.pos[1];
    if (!doc) throw new Error("suggest needs a note");
    const { graph } = load();
    const result = getLinkSuggestions(graph, {
      doc,
      workspace,
      limit: intFlag(parsed, "limit", 5),
      offset: intFlag(parsed, "offset", 0, { min: 0 }),
    });
    printResult(parsed, io, result);
    return isMissingResult(result) ? 1 : 0;
  }

  const runWrite = async (
    name: WriteToolName,
    input: Record<string, unknown>,
  ): Promise<number> => {
    const { graph } = load();
    const prepared = { ...input };
    if (typeof prepared.file === "string") {
      prepared.file = resolveNoteDocumentPath(
        graph,
        workspace,
        prepared.file,
        "file",
      );
    }
    const options: WriteToolOptions = { dryRun };
    const result = runWriteTool(
      name,
      workspace,
      prepared,
      settings.linkGuardianIgnore,
      options,
    );
    if (!dryRun) await refresh();
    printResult(parsed, io, result, result.summary);
    return 0;
  };

  if (command === "fix-link") {
    const [file, target, replacement] = parsed.pos.slice(1);
    if (!file || !target || !replacement) {
      throw new Error("fix-link needs <file> <target> <replacement>");
    }
    return runWrite("flow_fix_broken_link", {
      file,
      target,
      replacement,
    });
  }

  if (command === "add-tag") {
    const [file, tag] = parsed.pos.slice(1);
    if (!file || !tag) throw new Error("add-tag needs <file> <tag>");
    return runWrite("flow_add_tag", { file, tag });
  }

  if (command === "set-property") {
    const [file, key, value] = parsed.pos.slice(1);
    if (!file || !key || value === undefined) {
      throw new Error("set-property needs <file> <key> <value>");
    }
    return runWrite("flow_set_property", { file, key, value });
  }

  if (command === "new-note") {
    const p = parsed.pos[1];
    if (!p) throw new Error("new-note needs <path>");
    const templateFlag = flagString(parsed, "template");
    const hasContent =
      parsed.flags.content !== undefined ||
      parsed.flags["from-file"] !== undefined ||
      parsed.flags.stdin === true ||
      parsed.flags.type !== undefined;
    if (templateFlag !== undefined && hasContent) {
      throw new Error(
        "pass either --template or --content/--from-file/--stdin/--type, not both.",
      );
    }
    if (hasContent) {
      const hasBody =
        parsed.flags.content !== undefined ||
        parsed.flags["from-file"] !== undefined ||
        parsed.flags.stdin === true;
      const content = hasBody
        ? await readWriteContent(parsed, io, workspace)
        : undefined;
      const result = createNoteWithContent(
        workspace,
        {
          path: p,
          content,
          title: flagString(parsed, "title"),
          type: flagString(parsed, "type"),
        },
        { dryRun },
      );
      if (!dryRun) await refresh();
      printResult(parsed, io, result, result.summary);
      return 0;
    }
    let template = templateFlag;
    if (template !== undefined) {
      const { graph } = load();
      template = resolveNoteDocumentPath(
        graph,
        workspace,
        template,
        "template",
      );
    }
    return runWrite("flow_create_note_from_template", {
      path: p,
      title: flagString(parsed, "title"),
      template,
    });
  }

  if (command === "update-note" || command === "append-note") {
    const note = parsed.pos[1];
    if (!note) throw new Error(`${command} needs <note>`);
    const content = await readWriteContent(parsed, io, workspace);
    const expectedRaw = flagString(parsed, "expected-mtime");
    let expectedMtime: number | undefined;
    if (expectedRaw !== undefined) {
      expectedMtime = Number(expectedRaw);
      if (!Number.isFinite(expectedMtime) || expectedMtime < 0) {
        throw new Error("--expected-mtime must be a non-negative number.");
      }
    }
    const { graph } = load();
    const file = resolveNoteDocumentPath(graph, workspace, note, "note");
    const input: Record<string, unknown> = { file, content };
    if (expectedMtime !== undefined) input.expectedMtime = expectedMtime;
    const result =
      command === "update-note"
        ? updateNoteContent(workspace, input, { dryRun })
        : appendNoteContent(workspace, input, { dryRun });
    if (!dryRun && result.changed) await refresh();
    printResult(parsed, io, result, result.summary);
    return 0;
  }

  if (command === "link") {
    const [source, target] = parsed.pos.slice(1);
    if (!source || !target)
      throw new Error("link needs <source-note> <target-note>");
    const { graph } = load();
    const result = linkNote(
      workspace,
      graph,
      {
        source,
        target,
        alias: flagString(parsed, "alias"),
        heading: flagString(parsed, "heading"),
      },
      { dryRun },
    );
    if (!dryRun && result.changed) await refresh();
    printResult(parsed, io, result, result.summary);
    return 0;
  }

  throw new Error(unknownCommandMessage(command));
}

export async function runCli(argv: string[], io: CliIo): Promise<number> {
  const jsonRequested = argv.includes("--json");
  let parsed: ParsedArgs | undefined;
  try {
    parsed = parseArgv(argv);
    const rawCommand = parsed.pos[0] ?? "help";
    validateCommandFlags(parsed, rawCommand);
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
    if (parsed.flags.help === true || rawCommand === "help") {
      printHelp(parsed, rawCommand, io);
      return 0;
    }
    const resolved = resolveWorkspace(parsed.flags.workspace, io.cwd, io.env);
    const settings = readWorkspaceSettings(resolved.path, (message) =>
      io.stderr(`Warning: ${message}\n`),
    );
    if (resolved.implicit && !isLikelyVaultRoot(resolved.path, settings)) {
      throw new Error(
        `Not a Flow vault: no indexed files, .vscode, .flow or .git in ${resolved.path}. Pass --workspace <path> or run from a vault root.`,
      );
    }
    const storageRoot = io.storageRoot ?? getCliStorageRoot();
    return await runCommand(parsed, io, resolved.path, settings, storageRoot);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const json = parsed?.json ?? jsonRequested;
    if (json) {
      io.stderr(`${JSON.stringify({ error: message }, null, 2)}\n`);
    } else {
      io.stderr(`Error: ${message}\n`);
    }
    return 1;
  }
}
