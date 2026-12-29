/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * Generated blocks of the bundled skills (spec 159, ADR 0018).
 *
 * A bundled skill (`skills/<name>/SKILL.md`) is hand-written Markdown, except
 * for blocks that must match the code. Those sit between
 * `<!-- BEGIN GENERATED <id> … -->` and `<!-- END GENERATED <id> -->` and are
 * rewritten by `npm run generate:skills` from the generators below. The
 * `skillSections` parity test fails when the committed text drifts.
 *
 * The flow-markdown blocks are derived only from the `syntaxRegistry` tables
 * (spec 120, ADR 0005). Pure: no Node or VS Code API.
 */

import {
  LINT_RULES,
  SAVE_NORMALISATIONS,
  SUPPORTED_NOTES,
  SYNTAX_FEATURES,
  UNSUPPORTED_NOTES,
  type SyntaxNote,
} from "../../shared/syntaxRegistry";

/** Generators for one skill's blocks, keyed by block id. */
export type SkillSectionGenerators = Readonly<Record<string, () => string>>;

const BEGIN_RE = /^<!-- BEGIN GENERATED ([a-z0-9-]+)\b.*-->$/;
const END_RE = /^<!-- END GENERATED ([a-z0-9-]+) -->$/;

/** Wraps text in an inline code span whose fence is longer than any backtick run inside. */
function inlineCode(text: string): string {
  const runs = text.match(/`+/g) ?? [];
  const longest = runs.reduce((max, r) => Math.max(max, r.length), 0);
  const fence = "`".repeat(longest + 1);
  const pad = text.startsWith("`") || text.endsWith("`") ? " " : "";
  return `${fence}${pad}${text}${pad}${fence}`;
}

/** Fenced `markdown` block; uses a longer fence when the example contains one. */
function markdownBlock(example: string): string {
  const runs = example.match(/`{3,}/g) ?? [];
  const longest = runs.reduce((max, r) => Math.max(max, r.length), 0);
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}markdown\n${example}\n${fence}`;
}

function pushNotes(
  out: string[],
  heading: string,
  notes: readonly SyntaxNote[],
): void {
  out.push("");
  out.push(`## ${heading}`);
  out.push("");
  for (const n of notes) {
    const examples = n.examples.length
      ? ` ${n.examples.map(inlineCode).join(", ")}.`
      : "";
    out.push(`- ${n.name}:${examples} ${n.note}`);
  }
}

/** The sentence naming the features that render only in Flow. */
function flowOnlySection(): string {
  const names = SYNTAX_FEATURES.filter(
    (f) => f.handWritable && f.githubFallback,
  ).map((f) => f.name);
  return `Renders only in Flow, as plain text or code elsewhere (GitHub): ${names.join(", ")}. Use them when readers work in Flow.`;
}

/** Syntax per feature, Flow-only blocks, supported extras and unsupported syntax. */
function syntaxSection(): string {
  const out: string[] = ["## Syntax"];
  for (const feature of SYNTAX_FEATURES.filter((f) => f.handWritable)) {
    out.push("", `### ${feature.name}`, "", feature.whenToUse, "");
    out.push(markdownBlock(feature.example));
  }

  const notHandWritable = SYNTAX_FEATURES.filter((f) => !f.handWritable);
  if (notHandWritable.length > 0) {
    out.push("", "## Flow-only blocks", "");
    out.push(
      "Write the pointer or query yourself; never invent Excalidraw JSON, BPMN XML, DMN XML or form JSON bodies, and leave existing bodies unchanged. Tell readers to open the file in Flow.",
    );
    for (const feature of notHandWritable) {
      out.push("", `### ${feature.name}`, "");
      out.push(`Syntax: ${inlineCode(feature.syntax)}`, "", feature.whenToUse);
      if (feature.sample) out.push("", markdownBlock(feature.sample));
    }
  }

  pushNotes(out, "More supported syntax", SUPPORTED_NOTES);
  pushNotes(out, "Not supported", UNSUPPORTED_NOTES);
  return out.join("\n");
}

function normalisationsSection(): string {
  return (
    SAVE_NORMALISATIONS.map((n) => `${n.before} → ${n.after}`).join("; ") + "."
  );
}

function lintRulesSection(): string {
  const first = LINT_RULES[0].code;
  const last = LINT_RULES[LINT_RULES.length - 1].code;
  return `After you create or edit a Markdown file, fix every Problems-panel entry with source \`flow-markdown\` (${first} to ${last}) in it; each carries its fix. The Flow tool \`flow_validate_markdown\` returns the same findings for a text, plus Mermaid and OFK blocks that fail to parse.`;
}

/** Block generators per bundled skill name. A skill not listed has no generated blocks. */
export const SKILL_SECTION_GENERATORS: Readonly<
  Record<string, SkillSectionGenerators>
> = {
  "flow-markdown": {
    "flow-only": flowOnlySection,
    syntax: syntaxSection,
    normalisations: normalisationsSection,
    "lint-rules": lintRulesSection,
  },
};

/**
 * Rewrites every generated block of `source` from `generators`. Throws on an
 * unknown block id, an unclosed block, a mismatched end marker or a
 * generator whose block is missing from `source`.
 */
export function fillGeneratedSections(
  source: string,
  generators: SkillSectionGenerators,
): string {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  const seen = new Set<string>();
  let open: string | undefined;
  for (const line of lines) {
    const begin = BEGIN_RE.exec(line);
    const end = END_RE.exec(line);
    if (open === undefined) {
      if (end) throw new Error(`END GENERATED ${end[1]} without a BEGIN`);
      out.push(line);
      if (!begin) continue;
      const id = begin[1];
      const generate = generators[id];
      if (!generate) throw new Error(`Unknown generated block "${id}"`);
      seen.add(id);
      out.push(...generate().split("\n"));
      open = id;
    } else if (end) {
      if (end[1] !== open) {
        throw new Error(`END GENERATED ${end[1]} closes block "${open}"`);
      }
      out.push(line);
      open = undefined;
    } else if (begin) {
      throw new Error(`BEGIN GENERATED ${begin[1]} inside block "${open}"`);
    }
    // Lines inside an open block are the old generated text: dropped.
  }
  if (open !== undefined) throw new Error(`Block "${open}" is never closed`);
  const missing = Object.keys(generators).filter((id) => !seen.has(id));
  if (missing.length > 0) {
    throw new Error(`Missing generated block(s): ${missing.join(", ")}`);
  }
  return out.join("\n");
}

/** Removes the BEGIN/END GENERATED marker lines, keeping the text between them. */
export function stripSectionMarkers(text: string): string {
  return text
    .split("\n")
    .filter((line) => !BEGIN_RE.test(line) && !END_RE.test(line))
    .join("\n");
}
