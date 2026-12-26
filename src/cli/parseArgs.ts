import { closestMatch, suggestionSuffix } from "./didYouMean";

export interface ParsedArgs {
  pos: string[];
  flags: Record<string, string | boolean>;
  json: boolean;
}

export const BOOLEAN_FLAGS = new Set([
  "help",
  "version",
  "dry-run",
  "force",
  "tags",
  "hints",
  "stdin",
]);

export const VALUE_FLAGS = new Set([
  "workspace",
  "tag",
  "property",
  "value",
  "limit",
  "offset",
  "depth",
  "query",
  "include",
  "kind",
  "title",
  "template",
  "alias",
  "heading",
  "content",
  "from-file",
  "expected-mtime",
  "type",
]);

const ALL_FLAGS = [...BOOLEAN_FLAGS, ...VALUE_FLAGS, "json"];

export function unknownFlagMessage(key: string): string {
  const suggestion = closestMatch(key, ALL_FLAGS);
  return `Unknown flag "--${key}".${suggestionSuffix(
    suggestion ? `--${suggestion}` : undefined,
  )} Run flow help.`;
}

/**
 * Parse argv: positionals, `--flag`, `--flag value`, `--flag=value`, `--` to
 * end flags. Boolean flags never consume the next token; unknown flags and
 * missing values are errors.
 */
export function parseArgv(argv: string[]): ParsedArgs {
  const pos: string[] = [];
  const flags: Record<string, string | boolean> = {};
  let json = false;
  let endOfFlags = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (endOfFlags) {
      pos.push(arg);
      continue;
    }
    if (arg === "--") {
      endOfFlags = true;
      continue;
    }
    if (arg === "-h") {
      flags.help = true;
      continue;
    }
    if (arg === "-V") {
      flags.version = true;
      continue;
    }
    if (arg === "--json") {
      json = true;
      continue;
    }
    if (!arg.startsWith("--")) {
      pos.push(arg);
      continue;
    }
    const eq = arg.indexOf("=");
    const key = eq > 0 ? arg.slice(2, eq) : arg.slice(2);
    if (!key) throw new Error(`Unknown flag "${arg}". Run flow help.`);
    if (key === "json" || BOOLEAN_FLAGS.has(key)) {
      if (eq > 0) throw new Error(`--${key} does not take a value.`);
      flags[key] = true;
      continue;
    }
    if (!VALUE_FLAGS.has(key)) {
      throw new Error(unknownFlagMessage(key));
    }
    if (eq > 0) {
      const value = arg.slice(eq + 1);
      if (!value) throw new Error(`--${key} needs a value.`);
      flags[key] = value;
    } else {
      const next = argv[i + 1];
      if (next === undefined || next === "--" || next.startsWith("--")) {
        throw new Error(
          `--${key} needs a value (use --${key}=<value> for a value that starts with --).`,
        );
      }
      flags[key] = next;
      i++;
    }
  }
  return { pos, flags, json };
}
