import type {
  ProseMirrorJSON,
  NodeVisitor,
  WalkContext,
  MarkSpec,
  TableRowData,
  TableCellData,
  DiagramAsset,
} from "./types";
import type { OrderedListAttrs } from "../../shared/markdownExtensions";
import { EXTENSION_SERIALIZERS } from "./extensions/registry";
import { nextDiagramId } from "../../shared/diagramIds";
import { CLI_DIAGRAM_FORMAT_IDS } from "../../shared/diagramRegistry.generated";

const DIAGRAM_TYPES = new Set(["mermaid", "ofk", ...CLI_DIAGRAM_FORMAT_IDS]);

// ---------- ProseMirror JSON walker ----------

export function walkPmJson(
  node: ProseMirrorJSON,
  visitor: NodeVisitor,
  context: WalkContext,
): string {
  // Sequential per-type counters mirror the ones in collectDocumentPayload
  // so nodes without an explicit nodeId attr get a stable, deterministic key.
  // The linkedContent counter lives ON the root ctx as shared state so the
  // renderer and extension serializers share the same per-format sequence.
  // Reuse counters already on the context so page-by-page export walks
  // (pageViewExport) keep one sequence instead of reissuing asset ids.
  const linkedContentCounts =
    context.linkedContentCounts ?? new Map<string, number>();
  context.linkedContentCounts = linkedContentCounts;
  const diagramTypeCounts =
    context.diagramTypeCounts ?? new Map<string, number>();
  context.diagramTypeCounts = diagramTypeCounts;
  return walkPmNode(
    node,
    visitor,
    context,
    linkedContentCounts,
    diagramTypeCounts,
  );
}

function walkPmNode(
  node: ProseMirrorJSON,
  visitor: NodeVisitor,
  ctx: WalkContext,
  linkedContentCounts: Map<string, number>,
  diagramTypeCounts: Map<string, number>,
): string {
  const children = () =>
    (node.content ?? []).map((child) =>
      walkPmNode(child, visitor, ctx, linkedContentCounts, diagramTypeCounts),
    );

  if (EXTENSION_SERIALIZERS[node.type]) {
    return visitor.visitByExtension(node.type, node, ctx, (child) =>
      walkPmNode(child, visitor, ctx, linkedContentCounts, diagramTypeCounts),
    );
  }

  switch (node.type) {
    case "doc":
      return visitor.visitDocument(children());

    case "paragraph":
      return visitor.visitParagraph(children());

    case "heading": {
      const level = (node.attrs?.level ?? 1) as 1 | 2 | 3 | 4 | 5 | 6;
      return visitor.visitHeading(level, children());
    }

    case "blockquote":
      return visitor.visitBlockquote(children());

    case "bulletList":
      return visitor.visitBulletList(children());

    case "orderedList": {
      const attrs = node.attrs as OrderedListAttrs | undefined;
      const start = attrs?.start ?? 1;
      return visitor.visitOrderedList(children(), start);
    }

    case "listItem":
      return visitor.visitListItem(children());

    case "hardBreak":
      return visitor.visitHardBreak();

    case "horizontalRule":
      return visitor.visitHorizontalRule();

    case "blankLinePlaceholder":
      // Preserves extra blank lines in the markdown source only; it has no
      // content to export (it used to reach visitUnknown, which emitted an
      // "unknown node" comment into HTML exports).
      return "";

    case "text": {
      const marks = (node.marks ?? []) as MarkSpec[];
      // inline code mark → visitCodeInline
      const codeMark = marks.find((m) => m.type === "code");
      if (codeMark) return visitor.visitCodeInline(node.text ?? "");
      return visitor.visitText(
        node.text ?? "",
        marks.filter((m) => m.type !== "code"),
      );
    }

    case "codeBlock": {
      const lang = (node.attrs?.language as string | undefined) ?? "";
      const text = (node.content ?? []).map((c) => c.text ?? "").join("");
      return visitor.visitCodeBlock(lang, text);
    }

    case "image": {
      const src = (node.attrs?.src as string | undefined) ?? "";
      const alt = (node.attrs?.alt as string | undefined) ?? "";
      const relativeSrc =
        (node.attrs?.["markdown-src"] as string | undefined) ?? src;
      const ref = ctx.localImages.get(relativeSrc);
      // width/height can still be live numbers here (customImage.ts's resize
      // handler calls updateAttributes with Math.round(...) results) if the
      // document is exported before a save/reload round-trips them through
      // markdown serialization to strings — coerce defensively so the
      // downstream escapeXml/escapeHtml calls (which require a string) don't
      // throw on a raw number.
      const rawWidth = node.attrs?.width as string | number | undefined;
      const rawHeight = node.attrs?.height as string | number | undefined;
      const width =
        rawWidth !== undefined && rawWidth !== null
          ? String(rawWidth)
          : undefined;
      const height =
        rawHeight !== undefined && rawHeight !== null
          ? String(rawHeight)
          : undefined;
      const dimensions = width || height ? { width, height } : undefined;
      return visitor.visitImage(src, alt, ref, dimensions);
    }

    case "table": {
      // TableAttrs (src/shared/markdownExtensions.ts) documents the node's
      // one custom attr, dataContentWidth — it's a no-op today (always null
      // both ways, per editorExtensions.ts) and unread here, so there's no
      // real value to cast; the interface exists purely for future readers.
      const rows: TableRowData[] = (node.content ?? []).map((rowNode) => {
        const cells: TableCellData[] = (rowNode.content ?? []).map(
          (cellNode) => {
            const isHeader = cellNode.type === "tableHeader";
            const content = (cellNode.content ?? [])
              .map((c) =>
                walkPmNode(
                  c,
                  visitor,
                  ctx,
                  linkedContentCounts,
                  diagramTypeCounts,
                ),
              )
              .join("");
            return { content, isHeader };
          },
        );
        return { cells };
      });
      return visitor.visitTable(rows);
    }

    case "markdownFileLink": {
      // Local note links (`[text](note.md)`) are an atom node in the editor
      // (MarkdownFileLinkNode.ts), not a `link` mark. Export them exactly like
      // a link-marked text run so every renderer's link handling applies.
      const href = (node.attrs?.href as string | undefined) ?? "";
      const text = (node.attrs?.text as string | undefined) || href;
      return visitor.visitText(text, [{ type: "link", attrs: { href } }]);
    }

    default:
      if (DIAGRAM_TYPES.has(node.type)) {
        // MermaidAttrs (src/shared/markdownExtensions.ts) documents the
        // mermaid node's one attr, language — unread in this generic branch
        // (which doesn't key off it), so there's no real value to cast here
        // either; see the "table" case above.
        const explicitId = node.attrs?.nodeId as string | undefined;
        let nodeId: string;
        if (explicitId) {
          nodeId = explicitId;
        } else {
          // No nodeId attr (e.g. mermaid): use same sequential counter scheme
          // as collectDocumentPayload so the asset lookup key matches.
          nodeId = nextDiagramId(diagramTypeCounts, node.type);
        }
        const sourceCode = (node.content ?? [])
          .map((c) => c.text ?? "")
          .join("");
        const found: DiagramAsset = ctx.assets.get(nodeId) ?? {
          nodeId,
          format: node.type,
          pngDataUrl: "",
        };
        const view =
          node.type === "ofk" ? (node.attrs?.view as string | null) : null;
        const asset = view ? { ...found, view } : found;
        return visitor.visitDiagram(asset, sourceCode);
      }
      return visitor.visitUnknown(node.type);
  }
}
