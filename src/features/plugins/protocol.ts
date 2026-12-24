/**
 * protocol.ts — the plugin → host reporting protocol (spec 111).
 *
 * Pure types + a defensive parser, deliberately with NO `vscode` import so it
 * can be unit-tested without the vscode mock. The vscode-dependent rendering
 * and action execution live in reporting.ts.
 *
 * Python plugins emit protocol messages as sentinel-prefixed NDJSON on stdout
 * (`@@FLOWPLUGIN@@ {json}`); Node plugins construct the same objects in-process.
 * See specs/111-plugin-reporting-protocol/contracts/plugin-protocol.md.
 */

export const PLUGIN_PROTOCOL_SENTINEL = "@@FLOWPLUGIN@@ ";

export interface PluginProgressMessage {
  type: "progress";
  message: string;
  /** Reserved for future use; the status-bar reporter ignores it today. */
  increment?: number;
}

export type PluginActionKind = "openFile" | "openExternal" | "revealInExplorer";

export interface PluginAction {
  label: string;
  kind: PluginActionKind;
  /** Absolute file path, or a URL for `openExternal`. */
  target: string;
}

export type PluginResultStatus = "success" | "warning" | "error";

export interface PluginResultMessage {
  type: "result";
  status: PluginResultStatus;
  message?: string;
  detail?: string;
  actions?: PluginAction[];
}

export type PluginProtocolMessage = PluginProgressMessage | PluginResultMessage;

const ACTION_KINDS: ReadonlySet<string> = new Set([
  "openFile",
  "openExternal",
  "revealInExplorer",
]);
const RESULT_STATUSES: ReadonlySet<string> = new Set([
  "success",
  "warning",
  "error",
]);

function isString(v: unknown): v is string {
  return typeof v === "string";
}

function validateAction(raw: unknown): PluginAction | null {
  if (typeof raw !== "object" || raw === null) return null;
  const a = raw as Record<string, unknown>;
  if (!isString(a.label) || a.label.length === 0) return null;
  if (!isString(a.kind) || !ACTION_KINDS.has(a.kind)) return null;
  if (!isString(a.target) || a.target.length === 0) return null;
  return {
    label: a.label,
    kind: a.kind as PluginActionKind,
    target: a.target,
  };
}

/**
 * Parses one line of plugin stdout. Returns a validated protocol message for a
 * well-formed sentinel line, or `null` for a plain log line, a non-sentinel
 * line, malformed JSON, or an unrecognized/invalid message shape. Never throws
 * — a bad line is just treated as log output (FR-006).
 */
export function parseProtocolLine(line: string): PluginProtocolMessage | null {
  if (!line.startsWith(PLUGIN_PROTOCOL_SENTINEL)) return null;
  const json = line.slice(PLUGIN_PROTOCOL_SENTINEL.length).trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const m = parsed as Record<string, unknown>;

  if (m.type === "progress") {
    if (!isString(m.message) || m.message.length === 0) return null;
    const msg: PluginProgressMessage = { type: "progress", message: m.message };
    if (typeof m.increment === "number") msg.increment = m.increment;
    return msg;
  }

  if (m.type === "result") {
    if (!isString(m.status) || !RESULT_STATUSES.has(m.status)) return null;
    const result: PluginResultMessage = {
      type: "result",
      status: m.status as PluginResultStatus,
    };
    if (isString(m.message)) result.message = m.message;
    if (isString(m.detail)) result.detail = m.detail;
    if (Array.isArray(m.actions)) {
      const actions = m.actions
        .map(validateAction)
        .filter((a): a is PluginAction => a !== null);
      if (actions.length > 0) result.actions = actions;
    }
    return result;
  }

  return null;
}

/** True when `parseProtocolLine` would return a message for this line —
 * used by the runner to decide log-vs-protocol without re-parsing. */
export function isProtocolLine(line: string): boolean {
  return line.startsWith(PLUGIN_PROTOCOL_SENTINEL);
}
