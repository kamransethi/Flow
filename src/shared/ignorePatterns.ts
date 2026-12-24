/**
 * Gitignore-style path matching for the Link Guardian ignore list (spec 155).
 * Pure: no imports from other `src/` layers, so the extension host and the
 * MCP server share it.
 *
 * Supported subset: `#` comments, blank lines, `name/` (folder at any depth
 * and everything under it), a leading `/` (anchor to the root), `*`, `**`,
 * `?`, `[abc]` classes, and `!` re-include. The last matching rule decides;
 * a file under an excluded folder is only re-included if the folder is.
 */

export interface IgnoreRule {
  /** The line as written. */
  raw: string;
  negated: boolean;
  anchored: boolean;
  dirOnly: boolean;
  regex: RegExp;
  /** 1-based line in the text. */
  line: number;
}

export interface SkippedLine {
  line: number;
  text: string;
  reason: string;
}

export interface IgnoreMatch {
  ignored: boolean;
  pattern?: string;
}

export interface ParsedIgnoreList {
  rules: IgnoreRule[];
  skipped: SkippedLine[];
}

export interface IgnoreMatcher {
  (relPath: string): IgnoreMatch;
  match(relPath: string): IgnoreMatch;
  skipped: SkippedLine[];
}

const REGEX_SPECIAL = /[.+^${}()|\\\]]/;

/** Translate a gitignore body to a regex source, or return an error reason. */
function translate(body: string): { source: string } | { error: string } {
  let out = "";
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === "*") {
      if (body[i + 1] === "*") {
        const atStart = i === 0 || body[i - 1] === "/";
        const slashAfter = body[i + 2] === "/";
        if (atStart && slashAfter) {
          out += "(?:.*/)?";
          i += 2;
        } else {
          out += ".*";
          i += 1;
        }
      } else {
        out += "[^/]*";
      }
    } else if (c === "?") {
      out += "[^/]";
    } else if (c === "[") {
      const end = body.indexOf("]", i + 2);
      if (end === -1) return { error: "unterminated character class" };
      let cls = body.slice(i + 1, end);
      if (cls.startsWith("!")) cls = "^" + cls.slice(1);
      out += `[${cls.replace(/\\/g, "\\\\")}]`;
      i = end;
    } else if (REGEX_SPECIAL.test(c)) {
      out += "\\" + c;
    } else {
      out += c;
    }
  }
  return { source: out };
}

export function parseIgnoreList(text: string, flags = ""): ParsedIgnoreList {
  const rules: IgnoreRule[] = [];
  const skipped: SkippedLine[] = [];
  text.split(/\r?\n/).forEach((rawLine, index) => {
    const line = index + 1;
    const trimmed = rawLine.trim();
    if (trimmed === "" || trimmed.startsWith("#")) return;
    let body = trimmed;
    const negated = body.startsWith("!");
    if (negated) body = body.slice(1);
    const dirOnly = body.endsWith("/");
    if (dirOnly) body = body.slice(0, -1);
    const leadingSlash = body.startsWith("/");
    if (leadingSlash) body = body.slice(1);
    if (body === "") {
      skipped.push({ line, text: rawLine, reason: "empty pattern" });
      return;
    }
    const anchored = leadingSlash || body.includes("/");
    const t = translate(body);
    if ("error" in t) {
      skipped.push({ line, text: rawLine, reason: t.error });
      return;
    }
    const source = anchored ? `^${t.source}$` : `^(?:.*/)?${t.source}$`;
    rules.push({
      raw: trimmed,
      negated,
      anchored,
      dirOnly,
      regex: new RegExp(source, flags),
      line,
    });
  });
  return { rules, skipped };
}

export function createIgnoreMatcher(
  text: string,
  options: { caseInsensitive: boolean },
): IgnoreMatcher {
  const { rules, skipped } = parseIgnoreList(
    text,
    options.caseInsensitive ? "i" : "",
  );

  /** The deciding rule for one path, or undefined when none matches. */
  const decide = (p: string, isDir: boolean): IgnoreRule | undefined => {
    let decided: IgnoreRule | undefined;
    for (const rule of rules) {
      if (rule.dirOnly && !isDir) continue;
      if (rule.regex.test(p)) decided = rule;
    }
    return decided;
  };

  const match = (relPath: string): IgnoreMatch => {
    const segments = relPath
      .replace(/\\/g, "/")
      .split("/")
      .filter((s) => s !== "" && s !== ".");
    if (segments.length === 0 || rules.length === 0) return { ignored: false };
    for (let i = 1; i <= segments.length; i++) {
      const isDir = i < segments.length;
      const rule = decide(segments.slice(0, i).join("/"), isDir);
      if (rule && !rule.negated) return { ignored: true, pattern: rule.raw };
    }
    return { ignored: false };
  };

  return Object.assign((relPath: string) => match(relPath), {
    match,
    skipped,
  });
}
