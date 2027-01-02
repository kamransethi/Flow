/**
 * VS Code Language Model tool registrations (spec 247): every tool's name,
 * description and schema come from the canonical registry via the derived
 * catalog; this file only maps handlers. Write tools accept `dry_run` and
 * show a confirmation naming the file and change unless previewing.
 */

import * as path from "path";
import * as vscode from "vscode";
import { logInfo, logWarn } from "../../core/logger";
import { getExtensionConfig } from "../../config/extensionConfig";
import { loadIconCatalogSync, iconIndexPath } from "../../shared/iconCatalog";
import { noteAgentWrite } from "../../services/agentActivity";
import { getSemanticIndexService } from "../../services/semanticIndex";
import { semanticNotBuiltMessage } from "../../shared/semanticModel";
import type { ToolName } from "../../shared/toolCatalog";
import { validateMarkdownWithDiagrams } from "../../core/graph/validateMarkdown";
import { checkDiagram, loadMermaidParser } from "../../core/graph/diagrams";
import { getDiagramSyntax } from "../../core/graph/ofkDiagrams";
import { loadOfkEngine } from "../../core/graph/ofkEngine";
import {
  checkCliDiagram,
  cliDiagramSyntaxHelp,
  getCliDiagram,
} from "../../core/graph/cliDiagramChecks";
import {
  diagramAgentCapabilities,
  diagramFormatForFilePath,
  resolveDiagramFormat,
} from "../../shared/diagramFormats";
import type { GeneratedDiagramFormat } from "../../shared/diagramRegistry.generated";
import { iconSearchPaths, searchIcons } from "../../core/graph/iconSearch";
import {
  findDiagramIssues,
  getDiagram,
} from "../../core/graph/queries/diagrams";
import {
  createSnapshotCache,
  findDocs,
  findIssues,
  getBlastRadius,
  getDocWithContent,
  getLinkSuggestions,
  getNeighbourhood,
  getVaultStats,
  listDocs,
  queryReviewComments,
  type LoadedGraph,
} from "../../core/graph";
import {
  buildEditorContextResult,
  readEditorContextState,
} from "../../core/graph/editorContext";
import {
  describeWriteTool,
  linkNote,
  resolveNoteDocumentPath,
  resolveWriteWorkspace,
  runWriteTool,
} from "../../core/graph/writeTools";
import { NOTE_EXTENSIONS, WriteToolError } from "../../core/graph/writeToolFs";
import {
  appendNoteContent,
  updateNoteContent,
} from "../../core/graph/noteContent";
import { buildDoctorReport } from "../../core/graph/doctorReport";

const snapshotCache = createSnapshotCache();

function loadCacheForWorkspace(workspacePath: string): LoadedGraph {
  return snapshotCache.get(workspacePath);
}

function getDefaultWorkspacePath(): string {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? "";
}

function formatResult(result: unknown): string {
  return JSON.stringify(result, null, 2);
}

function requireDiagramCapability(
  kind: string,
  capability: "validate" | "get" | "syntax",
): GeneratedDiagramFormat {
  const format = resolveDiagramFormat(kind);
  if (!format) {
    throw new Error(
      `Unknown diagram kind "${kind}". Use a registered diagram format id.`,
    );
  }
  const caps = diagramAgentCapabilities(format.id);
  if (!caps?.[capability]) {
    throw new Error(
      `${format.label} does not support the ${capability} capability.`,
    );
  }
  return format;
}

export function registerLanguageModelTools(
  context: vscode.ExtensionContext,
): void {
  if (
    typeof (vscode.lm as unknown as { registerTool?: unknown }).registerTool !==
    "function"
  ) {
    logWarn(
      "[Flow][LLM]",
      "vscode.lm.registerTool not available — skipping LM tool registration",
    );
    return;
  }

  const lm = vscode.lm as unknown as {
    registerTool: (
      name: string,
      handler: vscode.LanguageModelTool<Record<string, unknown>>,
    ) => vscode.Disposable;
    tools?: readonly { name: string }[];
  };

  type LmHandler = (input: Record<string, unknown>) => Promise<string>;
  type Confirm = (input: Record<string, unknown>) =>
    | {
        title: string;
        message: string;
      }
    | undefined;
  const registerTool = (
    name: ToolName,
    handler: LmHandler,
    confirm?: Confirm,
  ) => {
    if (lm.tools?.some((tool) => tool.name === name)) {
      logInfo(
        "[Flow][LLM]",
        `LM tool already registered by another extension, skipping: ${name}`,
      );
      return;
    }
    try {
      const disposable = lm.registerTool(name, {
        prepareInvocation(
          options: vscode.LanguageModelToolInvocationPrepareOptions<
            Record<string, unknown>
          >,
          _token: vscode.CancellationToken,
        ): vscode.ProviderResult<vscode.PreparedToolInvocation> {
          if (!confirm) return { invocationMessage: `Running ${name}...` };
          const messages = confirm(options.input);
          if (!messages) return { invocationMessage: `Previewing ${name}...` };
          return {
            invocationMessage: `Running ${name}...`,
            confirmationMessages: messages,
          };
        },
        async invoke(
          options: vscode.LanguageModelToolInvocationOptions<
            Record<string, unknown>
          >,
          _token: vscode.CancellationToken,
        ): Promise<vscode.LanguageModelToolResult> {
          try {
            const result = await handler(options.input);
            return new vscode.LanguageModelToolResult([
              new vscode.LanguageModelTextPart(result),
            ]);
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            return new vscode.LanguageModelToolResult([
              new vscode.LanguageModelTextPart(
                JSON.stringify({ error: msg }, null, 2),
              ),
            ]);
          }
        },
      } as unknown as vscode.LanguageModelTool<Record<string, unknown>>);
      context.subscriptions.push(disposable);
      logInfo("[Flow][LLM]", `Registered LM tool: ${name}`);
    } catch (err) {
      logWarn(
        "[Flow][LLM]",
        `Failed to register LM tool '${name}': ${err instanceof Error ? err.message : err}`,
      );
    }
  };

  const ws = (input: Record<string, unknown>): string =>
    typeof input.workspace === "string" && input.workspace.trim()
      ? input.workspace.trim()
      : getDefaultWorkspacePath();

  const num = (v: unknown) => (typeof v === "number" ? v : undefined);
  const withWorkspace = (input: Record<string, unknown>) => {
    const workspacePath = ws(input);
    return {
      cache: loadCacheForWorkspace(workspacePath),
      input: { ...input, workspace: workspacePath },
    };
  };

  // Write tools never trust the agent's `workspace`: only an open folder counts.
  const writeRoot = (input: Record<string, unknown>): string =>
    resolveWriteWorkspace(
      input.workspace,
      (vscode.workspace.workspaceFolders ?? []).map((f) => f.uri.fsPath),
    );
  const isDry = (input: Record<string, unknown>) => input.dry_run === true;

  // Explicit .md/.markdown paths need no graph; only bare names/templates do.
  const resolveWriteNoteArg = (
    root: string,
    value: unknown,
    name: string,
  ): unknown => {
    if (typeof value !== "string") return value;
    const raw = value.trim();
    if (raw === "") {
      throw new WriteToolError(`${name} must be a non-empty string.`);
    }
    if (NOTE_EXTENSIONS.has(path.extname(raw).toLowerCase())) return raw;
    return resolveNoteDocumentPath(
      loadCacheForWorkspace(root).graph,
      root,
      raw,
      name,
    );
  };

  const writeHandler =
    (
      name:
        | "flow_fix_broken_link"
        | "flow_add_tag"
        | "flow_set_property"
        | "flow_create_note",
    ) =>
    async (input: Record<string, unknown>): Promise<string> => {
      const root = writeRoot(input);
      const dryRun = isDry(input);
      const prepared = { ...input };
      if (typeof prepared.file === "string") {
        prepared.file = resolveWriteNoteArg(root, prepared.file, "file");
      }
      if (
        name === "flow_create_note" &&
        typeof prepared.template === "string"
      ) {
        prepared.template = resolveWriteNoteArg(
          root,
          prepared.template,
          "template",
        );
      }
      const result = runWriteTool(
        name,
        root,
        prepared,
        getExtensionConfig().linkGuardianIgnore,
        { dryRun },
      );
      if (!dryRun) noteAgentWrite(path.join(root, result.file));
      return formatResult(result);
    };

  const addRelatedLinkHandler = async (
    input: Record<string, unknown>,
  ): Promise<string> => {
    const root = writeRoot(input);
    const dryRun = isDry(input);
    const cache = loadCacheForWorkspace(root);
    const result = linkNote(
      root,
      cache.graph,
      {
        source: input.file,
        target: input.target,
        alias: input.alias,
        heading: input.heading,
      },
      { dryRun },
    );
    if (!dryRun && result.changed) noteAgentWrite(path.join(root, result.file));
    return formatResult(result);
  };

  const noteContentHandler =
    (kind: "update" | "append") =>
    async (input: Record<string, unknown>): Promise<string> => {
      const root = writeRoot(input);
      const dryRun = isDry(input);
      const file = resolveWriteNoteArg(root, input.file, "file");
      const payload: Record<string, unknown> = {
        file,
        content: input.content,
      };
      if (input.expected_mtime !== undefined) {
        payload.expected_mtime = input.expected_mtime;
      }
      const result =
        kind === "update"
          ? updateNoteContent(root, payload, { dryRun })
          : appendNoteContent(root, payload, { dryRun });
      if (!dryRun && result.changed)
        noteAgentWrite(path.join(root, result.file));
      return formatResult(result);
    };

  const writeConfirm =
    (name: Parameters<typeof describeWriteTool>[0]) =>
    (input: Record<string, unknown>) => {
      if (isDry(input)) return undefined;
      const { title, message } = describeWriteTool(name, input);
      let workspacePath = "";
      try {
        workspacePath = writeRoot(input);
      } catch {
        // A refused workspace is reported when the tool runs, not here.
      }
      return {
        title,
        message: workspacePath
          ? `${message}\n\nWorkspace: ${workspacePath}`
          : message,
      };
    };

  const confirmFor =
    (title: string, build: (input: Record<string, unknown>) => string) =>
    (input: Record<string, unknown>) =>
      isDry(input) ? undefined : { title, message: build(input) };

  const bundleDir = path.join(
    context.extensionPath ?? "",
    "dist",
    "side-bundles",
  );
  const mermaidParser = loadMermaidParser(bundleDir);
  const ofkEngine = loadOfkEngine(bundleDir);
  let iconCatalog: ReturnType<typeof loadIconCatalogSync> | undefined;

  const handlers: Record<ToolName, LmHandler> = {
    flow_vault_overview: async (input) => {
      const { cache, input: args } = withWorkspace(input);
      return formatResult(getVaultStats(cache.graph, args));
    },

    flow_search_docs: async (input) => {
      const cache = loadCacheForWorkspace(ws(input));
      return formatResult(
        findDocs(cache.graph, cache.bodies, {
          query: String(input.query ?? ""),
          limit: num(input.limit) ?? 20,
          offset: num(input.offset) ?? 0,
        }),
      );
    },

    flow_semantic_search: async (input) => {
      const folders =
        Array.isArray(input.workspaces) && input.workspaces.length > 0
          ? input.workspaces.filter((w): w is string => typeof w === "string")
          : typeof input.workspace === "string" && input.workspace.trim()
            ? [input.workspace.trim()]
            : (vscode.workspace.workspaceFolders ?? []).map(
                (f) => f.uri.fsPath,
              );
      const service = getSemanticIndexService();
      if (!service || !getExtensionConfig().indexerSemanticEnabled) {
        throw new Error(
          semanticNotBuiltMessage(folders.join(", ") || "this workspace"),
        );
      }
      const limit =
        typeof input.limit === "number"
          ? Math.min(50, Math.max(1, Math.floor(input.limit)))
          : 10;
      return formatResult(
        await service.query(String(input.query ?? ""), {
          workspaces: folders,
          limit,
          expand: input.expand === true,
        }),
      );
    },

    flow_list_docs: async (input) => {
      const { cache, input: args } = withWorkspace(input);
      return formatResult(listDocs(cache.graph, args));
    },

    flow_get_doc: async (input) => {
      const { cache, input: args } = withWorkspace(input);
      return formatResult(
        getDocWithContent(
          cache.graph,
          String(args.workspace),
          args,
          cache.bodies,
        ),
      );
    },

    flow_review_comments: async (input) => {
      const workspacePath = ws(input);
      const cache = loadCacheForWorkspace(workspacePath);
      return formatResult(
        queryReviewComments(cache.graph, {
          doc: typeof input.doc === "string" ? input.doc : undefined,
          workspace: workspacePath,
          limit: num(input.limit) ?? 50,
          offset: num(input.offset) ?? 0,
        }),
      );
    },

    flow_neighbourhood: async (input) => {
      const { cache, input: args } = withWorkspace(input);
      return formatResult(getNeighbourhood(cache.graph, args));
    },

    flow_blast_radius: async (input) => {
      const { cache, input: args } = withWorkspace(input);
      return formatResult(getBlastRadius(cache.graph, args));
    },

    flow_find_issues: async (input) => {
      const { cache, input: args } = withWorkspace(input);
      return formatResult(
        await findIssues(cache.graph, args, (limit) =>
          findDiagramIssues(
            cache.graph,
            args.workspace,
            mermaidParser,
            limit,
            ofkEngine,
          ),
        ),
      );
    },

    flow_suggest_links: async (input) => {
      const { cache, input: args } = withWorkspace(input);
      return formatResult(getLinkSuggestions(cache.graph, args));
    },

    flow_fix_broken_link: writeHandler("flow_fix_broken_link"),
    flow_add_related_link: addRelatedLinkHandler,
    flow_add_tag: writeHandler("flow_add_tag"),
    flow_set_property: writeHandler("flow_set_property"),
    flow_create_note: writeHandler("flow_create_note"),
    flow_update_note: noteContentHandler("update"),
    flow_append_note: noteContentHandler("append"),

    flow_validate_markdown: async (input) => {
      if (iconCatalog === undefined) {
        iconCatalog = context.extensionPath
          ? loadIconCatalogSync(
              iconIndexPath(path.join(context.extensionPath, "dist")),
            )
          : null;
      }
      return formatResult(
        await validateMarkdownWithDiagrams(
          String(input.content ?? ""),
          iconCatalog,
          mermaidParser,
          ofkEngine,
        ),
      );
    },

    flow_validate_diagram: async (input) => {
      const kind = String(input.kind ?? "");
      const source = String(input.source ?? "");
      const format = requireDiagramCapability(kind, "validate");
      return formatResult(
        format.engine.kind === "cli"
          ? await checkCliDiagram(format.id as never, source)
          : await checkDiagram(format.id, source, mermaidParser, ofkEngine),
      );
    },

    flow_get_diagram: async (input) => {
      const root = ws(input);
      const kind = typeof input.kind === "string" ? input.kind : "";
      const rel = typeof input.path === "string" ? input.path : "";
      const format =
        resolveDiagramFormat(kind) ??
        (rel ? diagramFormatForFilePath(rel) : undefined);
      if (format) requireDiagramCapability(format.id, "get");
      if (format?.engine.kind === "cli") {
        return formatResult(
          await getCliDiagram(root, {
            ...(input as Record<string, unknown>),
            kind: format.id,
          }),
        );
      }
      return formatResult(
        await getDiagram(
          root,
          format
            ? { ...(input as Record<string, unknown>), kind: format.id }
            : input,
          ofkEngine,
        ),
      );
    },

    flow_search_icons: async (input) =>
      formatResult(
        searchIcons(
          input,
          iconSearchPaths(path.join(context.extensionPath ?? "", "dist")),
        ),
      ),

    flow_diagram_syntax: async (input) => {
      const kind = typeof input.kind === "string" ? input.kind : "";
      const format = requireDiagramCapability(kind, "syntax");
      if (format.engine.kind === "cli") {
        return formatResult({
          kind: format.id,
          family: typeof input.family === "string" ? input.family : null,
          text: cliDiagramSyntaxHelp(format.id),
        });
      }
      return formatResult(
        await getDiagramSyntax(
          { ...(input as Record<string, unknown>), kind: format.id },
          ofkEngine,
        ),
      );
    },

    flow_doctor: async () =>
      formatResult(
        await buildDoctorReport({
          cliVersion: String(
            (
              context.extension?.packageJSON as
                { version?: unknown } | undefined
            )?.version ?? "0.0.0",
          ),
          cliBuild: "extension",
          cwd: process.cwd(),
          env: process.env,
          explicitWorkspace: getDefaultWorkspacePath() || undefined,
          chromeConfiguredPath: getExtensionConfig().chromePath || undefined,
        }),
      ),

    flow_editor_context: async (input) => {
      const workspacePath = ws(input);
      const state = readEditorContextState(workspacePath);
      let graph: LoadedGraph["graph"] | null = null;
      if (state) {
        try {
          graph = loadCacheForWorkspace(workspacePath).graph;
        } catch {
          graph = null;
        }
      }
      return formatResult(
        buildEditorContextResult(workspacePath, state, graph),
      );
    },
  };

  const confirmations: Partial<Record<ToolName, Confirm>> = {
    flow_fix_broken_link: writeConfirm("flow_fix_broken_link"),
    flow_add_related_link: confirmFor(
      "Add a related link",
      (input) =>
        `Change ${String(input.file ?? "")}: add a wikilink to "${String(input.target ?? "")}" under ## Related.`,
    ),
    flow_add_tag: writeConfirm("flow_add_tag"),
    flow_set_property: writeConfirm("flow_set_property"),
    flow_create_note: writeConfirm("flow_create_note"),
    flow_update_note: confirmFor(
      "Update a note",
      (input) =>
        `Change ${String(input.file ?? "")}: replace its full content. Refuses if expected_mtime no longer matches.`,
    ),
    flow_append_note: confirmFor(
      "Append to a note",
      (input) =>
        `Change ${String(input.file ?? "")}: append content to the end. Refuses if expected_mtime no longer matches.`,
    ),
  };

  for (const name of Object.keys(handlers) as ToolName[]) {
    registerTool(name, handlers[name], confirmations[name]);
  }
}
