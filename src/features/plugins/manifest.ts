/**
 * manifest.ts — plugin.json parsing and validation (spec 110).
 *
 * A hand-written validator rather than a JSON-Schema-validator dependency:
 * the manifest shape is small and stable (see
 * specs/110-plugin-architecture/contracts/plugin-manifest.schema.json for
 * the canonical schema this mirrors), so a runtime validator library would
 * be a dependency for a few dozen lines of checks.
 */

export interface PluginCommand {
  id: string;
  title: string;
  whenExtensions?: string[];
  paletteOnly?: boolean;
  args?: string[];
  chainsTo?: string;
  /**
   * Extra args appended when `conversion.extractEmbeddedMedia` is on — the
   * flag that makes the command inline images as base64 data URIs, which the
   * host then extracts to the media folder (embeddedMedia.ts).
   */
  embeddedMediaArgs?: string[];
}

export interface PluginManifest {
  manifestVersion: 1;
  id: string;
  displayName: string;
  runtime: "python" | "node";
  pythonVersion?: string;
  entry: string;
  requirements?: string;
  commands: PluginCommand[];
}

export type ManifestValidationResult =
  { ok: true; manifest: PluginManifest } | { ok: false; error: string };

const ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const COMMAND_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/;
const EXTENSION_PATTERN = /^\.[a-zA-Z0-9]+$/;
const PYTHON_VERSION_PATTERN = /^3\.\d+$/;

function isString(v: unknown): v is string {
  return typeof v === "string";
}

function validateCommand(raw: unknown, index: number): string | PluginCommand {
  if (typeof raw !== "object" || raw === null) {
    return `commands[${index}] must be an object`;
  }
  const c = raw as Record<string, unknown>;
  if (!isString(c.id) || !COMMAND_ID_PATTERN.test(c.id)) {
    return `commands[${index}].id must be a non-empty alphanumeric string`;
  }
  if (!isString(c.title) || c.title.length === 0) {
    return `commands[${index}].title must be a non-empty string`;
  }
  if (c.whenExtensions !== undefined) {
    if (
      !Array.isArray(c.whenExtensions) ||
      c.whenExtensions.length === 0 ||
      !c.whenExtensions.every((e) => isString(e) && EXTENSION_PATTERN.test(e))
    ) {
      return `commands[${index}].whenExtensions must be a non-empty array of ".ext" strings`;
    }
  }
  if (c.paletteOnly !== undefined && typeof c.paletteOnly !== "boolean") {
    return `commands[${index}].paletteOnly must be a boolean`;
  }
  if (c.args !== undefined) {
    if (!Array.isArray(c.args) || !c.args.every(isString)) {
      return `commands[${index}].args must be an array of strings`;
    }
  }
  if (c.chainsTo !== undefined && !isString(c.chainsTo)) {
    return `commands[${index}].chainsTo must be a string`;
  }
  if (
    c.embeddedMediaArgs !== undefined &&
    (!Array.isArray(c.embeddedMediaArgs) ||
      !c.embeddedMediaArgs.every(isString))
  ) {
    return `commands[${index}].embeddedMediaArgs must be an array of strings`;
  }
  return {
    id: c.id,
    title: c.title,
    whenExtensions: c.whenExtensions as string[] | undefined,
    paletteOnly: c.paletteOnly as boolean | undefined,
    args: c.args as string[] | undefined,
    chainsTo: c.chainsTo as string | undefined,
    embeddedMediaArgs: c.embeddedMediaArgs as string[] | undefined,
  };
}

/** Validates a parsed `plugin.json`. Never throws — every failure mode
 * returns `{ ok: false, error }` so a bad manifest never takes down
 * discovery of every other plugin (FR-006). */
export function validateManifest(raw: unknown): ManifestValidationResult {
  if (typeof raw !== "object" || raw === null) {
    return { ok: false, error: "plugin.json must contain a JSON object" };
  }
  const m = raw as Record<string, unknown>;

  if (m.manifestVersion !== 1) {
    return {
      ok: false,
      error: `unsupported manifestVersion "${String(m.manifestVersion)}" — this extension only understands manifestVersion 1`,
    };
  }
  if (!isString(m.id) || !ID_PATTERN.test(m.id)) {
    return { ok: false, error: "id must match ^[a-z0-9][a-z0-9-]*$" };
  }
  if (!isString(m.displayName) || m.displayName.length === 0) {
    return { ok: false, error: "displayName must be a non-empty string" };
  }
  if (m.runtime !== "python" && m.runtime !== "node") {
    return { ok: false, error: 'runtime must be "python" or "node"' };
  }
  if (!isString(m.entry) || m.entry.length === 0) {
    return { ok: false, error: "entry must be a non-empty string" };
  }
  if (m.runtime === "python") {
    if (
      !isString(m.pythonVersion) ||
      !PYTHON_VERSION_PATTERN.test(m.pythonVersion)
    ) {
      return {
        ok: false,
        error:
          'pythonVersion is required and must look like "3.12" when runtime is "python"',
      };
    }
    if (!isString(m.requirements) || m.requirements.length === 0) {
      return {
        ok: false,
        error: 'requirements is required when runtime is "python"',
      };
    }
  }
  if (!Array.isArray(m.commands) || m.commands.length === 0) {
    return { ok: false, error: "commands must be a non-empty array" };
  }
  const commands: PluginCommand[] = [];
  for (let i = 0; i < m.commands.length; i++) {
    const result = validateCommand(m.commands[i], i);
    if (typeof result === "string") {
      return { ok: false, error: result };
    }
    commands.push(result);
  }
  if (m.runtime === "python") {
    for (const command of commands) {
      const hasArgs = Array.isArray(command.args) && command.args.length > 0;
      if (!hasArgs && !command.chainsTo) {
        return {
          ok: false,
          error: `command "${command.id}" has no args and no chainsTo — a python command must have one or the other`,
        };
      }
    }
  }

  return {
    ok: true,
    manifest: {
      manifestVersion: 1,
      id: m.id,
      displayName: m.displayName,
      runtime: m.runtime,
      pythonVersion: m.pythonVersion as string | undefined,
      entry: m.entry,
      requirements: m.requirements as string | undefined,
      commands,
    },
  };
}
