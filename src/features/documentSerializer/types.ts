// ProseMirror JSON shape (minimal — only what the walker reads)
export interface ProseMirrorJSON {
  type: string;
  attrs?: Record<string, unknown>;
  content?: ProseMirrorJSON[];
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
  text?: string;
}

export interface DiagramAsset {
  nodeId: string;
  format: string;
  pngDataUrl: string;
  /** An OFK diagram's chosen view (spec 168); null or absent for the first. */
  view?: string | null;
}

export interface LocalImageRef {
  relativeSrc: string;
  absolutePath: string;
}

export interface WalkContext {
  assets: Map<string, DiagramAsset>;
  localImages: Map<string, LocalImageRef>;
  /** Set once by walkPmJson on the root ctx and shared by reference across ctx copies; tracks per-format counts for linkedContent nodes (which have no nodeId attr). */
  linkedContentCounts?: Map<string, number>;
  /** Same sharing contract as linkedContentCounts, for diagram node ids. */
  diagramTypeCounts?: Map<string, number>;
}

export interface MarkSpec {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface TableCellData {
  content: string;
  isHeader: boolean;
}

export interface TableRowData {
  cells: TableCellData[];
}

export interface NodeVisitor {
  visitDocument(children: string[]): string;
  visitParagraph(children: string[]): string;
  visitHeading(level: 1 | 2 | 3 | 4 | 5 | 6, children: string[]): string;
  visitBlockquote(children: string[]): string;
  visitBulletList(items: string[]): string;
  visitOrderedList(items: string[], start: number): string;
  visitListItem(children: string[]): string;
  visitText(text: string, marks: MarkSpec[]): string;
  /** Apply `marks` to children that are already rendered (and escaped). */
  visitMarkedContent(rendered: string, marks: MarkSpec[]): string;
  visitHardBreak(): string;
  visitHorizontalRule(): string;
  visitLink(
    href: string,
    title: string | undefined,
    children: string[],
  ): string;
  visitCodeBlock(lang: string, text: string): string;
  visitCodeInline(text: string): string;
  visitTable(rows: TableRowData[]): string;
  visitDiagram(asset: DiagramAsset, sourceCode: string): string;
  visitImage(
    src: string,
    alt: string,
    ref: LocalImageRef | undefined,
    dimensions: { width?: string; height?: string } | undefined,
  ): string;
  visitFrontmatter(): string;
  visitUnknown(nodeType: string): string;
  visitByExtension(
    nodeType: string,
    node: ProseMirrorJSON,
    ctx: WalkContext,
    walk: (child: ProseMirrorJSON) => string,
  ): string;
}

export interface ExtensionSerializer<Attrs> {
  visitHtml(
    node: { attrs: Attrs; content?: ProseMirrorJSON[] },
    ctx: WalkContext,
    walk: (child: ProseMirrorJSON) => string,
  ): string;
}
