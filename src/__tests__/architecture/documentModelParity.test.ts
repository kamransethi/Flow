/** @jest-environment jsdom */

/**
 * Document-model parity — every node and mark in the PRODUCTION editor schema
 * must be handled by each pipeline that keys on node/mark names, or be listed
 * in that pipeline's IGNORED map with the reason.
 *
 * Why: the schema and the serializers were maintained separately and drifted.
 * `horizontalRule` was missing from the schema, so `---` vanished on every
 * save, and no test noticed because each pipeline was only tested against
 * its own hand-picked inputs. These tests derive the inputs from the schema
 * itself (see src/__tests__/helpers/productionSchema.ts), so a new node or
 * mark fails here until every pipeline handles it or says why not.
 *
 * Covered: the TipTap markdown pipeline (save/load), the PM-JSON export walker
 * (HTML export), the export mark renderers and the GFM table-cell serializer.
 * HTML paste keys on HTML tags, not schema names, and is not covered yet.
 */

import { Node as PMNode } from "@tiptap/pm/model";
import { getExtensionField, resolveExtensions } from "@tiptap/core";
import { productionMarkdownPipeline } from "../helpers/productionSchema";
import { SYNTAX_FEATURES } from "../../services/markdownSyntax";
import { walkPmJson } from "../../features/documentSerializer/walker";
import { applyMarksHtml } from "../../features/documentSerializer/renderers/markUtils";
import { renderCellContent } from "../../webview/utils/tableMarkdownSerializer";
import { setPreserveHtmlComments } from "../../webview/extensions/htmlComment";
import { registerRenderer } from "../../webview/extensions/contentRenderers";
import type { ContentRenderer } from "../../webview/extensions/contentRenderers/types";
import type {
  MarkSpec,
  NodeVisitor,
  WalkContext,
} from "../../features/documentSerializer/types";
import { MessageType } from "../../shared/messageTypes";
import "../../webview/extensions/contentRenderers/bpmnRenderer";

// A spreadsheet-shaped renderer, so the golden document can contain a
// linkedContentTable without loading the real IronCalc embed.
const tableRenderer: ContentRenderer = {
  format: "spreadsheet",
  fileExtension: ".csv",
  requiresExternal: true,
  contentType: "table",
  parseContent: (raw: string) => ({ csvBody: raw, meta: null, rows: [] }),
  renderPreview: () => document.createElement("div"),
  openEditor: () => {},
  onSaved: MessageType.SPREADSHEET_SAVED,
  extractSavedContent: () => "",
  serializeContent: (d) => (typeof d === "string" ? d : ""),
  defaultFilename: (docName, i) => `${docName}-spreadsheet-${i}.csv`,
  stub: "A,B\n,",
};
registerRenderer(tableRenderer);

const { extensions, schema, markdown } = productionMarkdownPipeline();
const NODES = Object.keys(schema.nodes);
const MARKS = Object.keys(schema.marks);

/** Table rows and cells are rendered by their parent `table` node. */
const TABLE_CHILDREN = {
  tableRow: "rendered by the table node",
  tableCell: "rendered by the table node",
  tableHeader: "rendered by the table node",
};

const SAMPLE_MARK_ATTRS: Record<string, Record<string, unknown>> = {
  link: { href: "https://example.com" },
  textStyle: { color: "red" },
  highlight: { color: "yellow" },
  // `&#120;` is "x": the sample text is the decoded reference.
  characterReference: { raw: "&#120;" },
};

function markSpec(name: string): MarkSpec[] {
  return [{ type: name, attrs: SAMPLE_MARK_ATTRS[name] ?? {} }];
}

function uncovered(
  names: string[],
  handled: (name: string) => boolean,
  ignored: Record<string, string>,
): string[] {
  return names.filter((n) => !handled(n) && !(n in ignored));
}

describe("schema completeness", () => {
  // Everything below derives its inputs from the schema, so a construct that
  // is missing from the schema altogether is invisible to it. This is the one
  // hand-kept list: every CommonMark/GFM construct must have a node or mark.
  const MARKDOWN_NODES = [
    "paragraph",
    "heading",
    "blockquote",
    "codeBlock",
    "horizontalRule",
    "bulletList",
    "orderedList",
    "listItem",
    "taskList",
    "taskItem",
    "table",
    "image",
    "hardBreak",
  ];
  const MARKDOWN_MARKS = ["bold", "italic", "strike", "code", "link"];

  it("has a node for every CommonMark/GFM block and inline construct", () => {
    expect(MARKDOWN_NODES.filter((n) => !NODES.includes(n))).toEqual([]);
  });

  it("has a mark for every CommonMark/GFM inline style", () => {
    expect(MARKDOWN_MARKS.filter((m) => !MARKS.includes(m))).toEqual([]);
  });
});

describe("TipTap markdown pipeline (open/save)", () => {
  const IGNORED: Record<string, string> = { ...TABLE_CHILDREN };
  const byName = new Map(resolveExtensions(extensions).map((e) => [e.name, e]));
  const renders = (name: string) => {
    const ext = byName.get(name);
    return !!ext && !!getExtensionField(ext, "renderMarkdown");
  };

  it("every schema node and mark has a renderMarkdown", () => {
    expect(uncovered([...NODES, ...MARKS], renders, IGNORED)).toEqual([]);
  });

  it("the IGNORED list has no stale entries", () => {
    for (const name of Object.keys(IGNORED)) {
      expect(NODES.includes(name) || MARKS.includes(name)).toBe(true);
    }
  });
});

describe("golden document round trip", () => {
  // Every hand-writable syntax-registry example plus the base constructs and
  // custom nodes the registry does not demonstrate.
  const BASE = [
    "> quoted **bold** *italic* ~~strike~~ ++underline++ `code` [link](https://example.com)",
    "```js\nconst a = 1;\n```",
    "- bullet\n  - nested\n\n1. ordered",
    "---",
    "See [a note](other-note.md) and <kbd>Ctrl</kbd>.",
    "Inline <!-- inline comment --> text.",
    "<!-- block comment -->",
    "%% Dana: block review comment %%",
    "<div>raw block</div>",
    "```bpmn\n<definitions/>\n```",
    "```spreadsheet\npath: ./budget.csv\nname: Budget\n```",
    "```d2\na -> b\n```",
    "```dot\ndigraph { a -> b }\n```",
    "# Heading",
    "AT&amp;T &copy; &#169;",
  ];
  const GOLDEN = [
    // Frontmatter is split off before the editor parses the body (and is
    // only frontmatter at the top of a file), so it is not part of the body.
    ...SYNTAX_FEATURES.filter(
      (f) => f.handWritable && f.id !== "frontmatter",
    ).map((f) => f.example),
    ...BASE,
  ].join("\n\n");

  const IGNORED: Record<string, string> = {
    blankLinePlaceholder:
      "not produced by a headless markdown.parse; its open/save round trip is " +
      "covered through the real bundle in playwright/document-fidelity.spec.ts",
  };

  beforeAll(() => setPreserveHtmlComments(true));
  afterAll(() => setPreserveHtmlComments(false));

  function typesIn(md: string): { nodes: Set<string>; marks: Set<string> } {
    const doc = PMNode.fromJSON(schema, markdown.parse(md));
    const nodes = new Set<string>(["doc"]);
    const marks = new Set<string>();
    doc.descendants((n) => {
      nodes.add(n.type.name);
      n.marks.forEach((m) => marks.add(m.type.name));
    });
    return { nodes, marks };
  }

  it("parses into every schema node and mark", () => {
    const { nodes, marks } = typesIn(GOLDEN);
    expect(uncovered(NODES, (n) => nodes.has(n), IGNORED)).toEqual([]);
    expect(uncovered(MARKS, (m) => marks.has(m), IGNORED)).toEqual([]);
  });

  it("keeps every node and mark through a save and reopen", () => {
    const first = PMNode.fromJSON(schema, markdown.parse(GOLDEN));
    const saved = markdown.serialize(first.toJSON() as never);
    const { nodes, marks } = typesIn(saved);
    const before = typesIn(GOLDEN);
    expect([...before.nodes].filter((n) => !nodes.has(n))).toEqual([]);
    expect([...before.marks].filter((m) => !marks.has(m))).toEqual([]);
  });

  it("is stable on a second save", () => {
    const once = markdown.serialize(
      PMNode.fromJSON(schema, markdown.parse(GOLDEN)).toJSON() as never,
    );
    const twice = markdown.serialize(
      PMNode.fromJSON(schema, markdown.parse(once)).toJSON() as never,
    );
    expect(twice).toBe(once);
  });
});

describe("export walker (HTML export)", () => {
  const IGNORED: Record<string, string> = { ...TABLE_CHILDREN };

  it("handles every schema node instead of falling through to visitUnknown", () => {
    const unknown: string[] = [];
    const visitor = new Proxy({} as NodeVisitor, {
      get: (_target, prop) =>
        prop === "visitUnknown"
          ? (type: string) => {
              unknown.push(type);
              return "";
            }
          : () => "",
    });
    const ctx = { assets: new Map(), localImages: new Map() } as WalkContext;
    for (const type of NODES) {
      walkPmJson(
        type === "text"
          ? { type, text: "x" }
          : { type, attrs: {}, content: [] },
        visitor,
        ctx,
      );
    }
    expect(unknown.filter((t) => !(t in IGNORED))).toEqual([]);
  });
});

describe("mark renderers", () => {
  const cell = (name: string) =>
    renderCellContent(
      {
        type: "tableCell",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "x", marks: markSpec(name) }],
          },
        ],
      },
      undefined,
    );

  // Marks whose export output is the plain text, on purpose.
  const EXPORTS_AS_TEXT: Record<string, string> = {
    characterReference:
      "records how a character was written in the Markdown source (ADR 0005); " +
      "exports print the decoded character itself",
  };

  it.each([
    [
      "HTML export",
      (m: string) => applyMarksHtml("x", markSpec(m), (s) => s),
      EXPORTS_AS_TEXT,
    ],
    ["GFM table cells", cell, {}],
  ])("%s renders every schema mark", (_label, render, ignored) => {
    expect(MARKS.filter((m) => render(m) === "x" && !(m in ignored))).toEqual(
      [],
    );
  });
});
