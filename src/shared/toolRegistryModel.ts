/**
 * Canonical tool registry (spec 247): one definition per capability, shared by
 * the CLI help, the MCP tools/list specs, the LM catalog/contributions and the
 * generated docs listing. Pure data and helpers — no vscode, no zod.
 *
 * Surfaces: CLI `flow <kebab stem>`, MCP/LM `flow_<stem>`. Every capability is
 * on CLI + MCP + LM unless a waiver below carries a reason; parity tests
 * enforce the table exactly.
 */

export type ToolGroup =
  "Orient" | "Read" | "Graph health" | "Write" | "Diagrams" | "Session";

export type ToolSurface = "cli" | "mcp" | "lm";

export type ToolHint =
  | "read"
  | "additive"
  | "additive-nonidempotent"
  | "destructive"
  | "create"
  | "attach"
  | null;

export interface ToolProperty {
  type: "string" | "integer" | "number" | "boolean" | "array";
  description: string;
  enum?: readonly string[];
  items?: { type: "string" };
  minLength?: number;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  default?: unknown;
}

export interface ToolInputSchema {
  type: "object";
  properties: Record<string, ToolProperty>;
  required?: readonly string[];
}

export interface ToolCliFlag {
  name: string;
  kind: "boolean" | "value";
  description: string;
}

export interface Capability {
  stem: string;
  group: ToolGroup;
  summary: string;
  description: string;
  hints: ToolHint;
  cli: boolean;
  mcp: boolean;
  lm: boolean;
  waivers: Partial<Record<ToolSurface, string>>;
  inputSchema: ToolInputSchema;
  /** Output shape note shown in generated docs. */
  output: string;
  /** CLI command name; defaults to the kebab stem (mcp_server is `mcp`). */
  cliCommand?: string;
  /** Schema keys passed as positionals, in order (also accepted as flags). */
  positionals?: readonly string[];
  /** Schema key -> CLI flag name when it differs from kebab-case. */
  cliFlags?: Record<string, string>;
  /** CLI-only input channels (from-file, stdin, file). */
  cliOnlyFlags?: readonly ToolCliFlag[];
  /** Keep positional values that start with `--` behind `--` (search query/note names). */
  example: { cli?: string; call?: string };
  /** Related/next-step command stems or sentence for per-command help. */
  next?: string;
  lmIcon: string;
  lmDisplayName: string;
}

export const WS: ToolProperty = {
  type: "string",
  description:
    "Absolute vault root (optional; defaults to the open folder, FLOW_WORKSPACE_PATH, cwd or the attached MCP vault).",
};

export const DRY: ToolProperty = {
  type: "boolean",
  default: false,
  description:
    "Preview the exact change without writing to disk (default false).",
};

export const CONTENT_CHANNELS: readonly ToolCliFlag[] = [
  {
    name: "from-file",
    kind: "value",
    description: "Read content from a workspace-relative file.",
  },
  {
    name: "stdin",
    kind: "boolean",
    description: "Read content from standard input.",
  },
];

export const LIMIT_200: ToolProperty = {
  type: "integer",
  exclusiveMinimum: 0,
  default: 200,
  description: "Maximum results to return (default 200).",
};

export const OFFSET: ToolProperty = {
  type: "integer",
  minimum: 0,
  default: 0,
  description: "Number of results to skip (default 0).",
};

export const DOC_PARAM: ToolProperty = {
  type: "string",
  minLength: 1,
  description:
    "Doc identifier: vault-relative path preferred; a bare name or title works only when unique, otherwise the result lists matches to retry with.",
};

export const NOTE_FILE: ToolProperty = {
  type: "string",
  minLength: 1,
  description: "Workspace-relative Markdown path (or unique note name/title).",
};

export const WAIVER_SEMANTIC =
  "Embeddings index + model lifecycle live in the extension host today; headless port is separate scope. Revisit when the index is a shared core service.";
export const WAIVER_EDITOR = "Editor selection/cursor exist only in VS Code.";
export const WAIVER_SESSION =
  "MCP session state; CLI uses --workspace, LM uses open folders.";
export const WAIVER_INDEX =
  "Implicit indexing on attach/open; explicit refresh is a scripting/CI need.";
export const WAIVER_PROCESS = "Process entry point, not a capability.";
