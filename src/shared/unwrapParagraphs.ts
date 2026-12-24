import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import { extractFrontmatter } from "./frontmatterUtils";

/** Result of {@link unwrapParagraphs}. */
export interface UnwrapResult {
  text: string;
  /** Paragraphs whose source changed. 0 means `text` equals the input. */
  paragraphsChanged: number;
}

interface MdNode {
  type: string;
  children?: MdNode[];
  position?: { start: { offset?: number }; end: { offset?: number } };
}

interface Edit {
  start: number;
  end: number;
  value: string;
}

const HARD_BREAK = /( {2,}|\\)$/;
const ALERT_MARKER = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i;
const BLOCKQUOTE_PREFIX = /^[ \t]*(?:>[ \t]*)*/;
const INDENT = /^[ \t]*/;
const TAG_ONLY = /^<\/?[A-Za-z][\w:-]*(?:\s[^<>]*)?\/?>$/;

/** One paragraph's source with its soft line breaks replaced by a space. */
function unwrapParagraph(source: string, inBlockquote: boolean): string {
  const parts = source.split(/(\r?\n)/);
  const prefix = inBlockquote ? BLOCKQUOTE_PREFIX : INDENT;
  let out = parts[0];
  let prevLine = parts[0];
  for (let i = 2; i < parts.length; i += 2) {
    const separator = parts[i - 1];
    const line = parts[i];
    const afterAlertMarker =
      i === 2 && ALERT_MARKER.test(parts[0].replace(prefix, ""));
    const nextIsTag = TAG_ONLY.test(line.replace(prefix, "").trim());
    const prevIsTag = TAG_ONLY.test(prevLine.replace(prefix, "").trim());
    if (
      HARD_BREAK.test(prevLine) ||
      afterAlertMarker ||
      nextIsTag ||
      prevIsTag
    ) {
      out += separator + line;
    } else {
      out = `${out.replace(/[ \t]+$/, "")} ${line.replace(prefix, "")}`;
    }
    prevLine = line;
  }
  return out;
}

function collectEdits(
  node: MdNode,
  source: string,
  inBlockquote: boolean,
  edits: Edit[],
): void {
  if (node.type === "paragraph") {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start === undefined || end === undefined) return;
    const original = source.slice(start, end);
    const value = unwrapParagraph(original, inBlockquote);
    if (value !== original) edits.push({ start, end, value });
    return;
  }
  const nested = inBlockquote || node.type === "blockquote";
  for (const child of node.children ?? []) {
    collectEdits(child, source, nested, edits);
  }
}

/**
 * Removes hard-wrapped line breaks inside paragraphs and nothing else.
 *
 * Only `paragraph` nodes are rewritten, through their source offsets, so every
 * other byte (tables, code, HTML, frontmatter, list indentation) is copied
 * through unchanged. Hard breaks, the line after a GitHub alert marker and
 * lines holding only an HTML tag are kept. See specs/150-unwrap-paragraphs/spec.md.
 */
export function unwrapParagraphs(content: string): UnwrapResult {
  const frontmatter = extractFrontmatter(content);
  const head = frontmatter
    ? content.slice(0, content.length - frontmatter.body.length)
    : "";
  const body = frontmatter ? frontmatter.body : content;

  const tree = unified().use(remarkParse).use(remarkGfm).parse(body) as MdNode;
  const edits: Edit[] = [];
  collectEdits(tree, body, false, edits);

  let text = body;
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    text = text.slice(0, edit.start) + edit.value + text.slice(edit.end);
  }
  return { text: head + text, paragraphsChanged: edits.length };
}
