/**
 * Editor command metadata for diagram inserts (split out of
 * editorCommandMeta.ts to keep that file within its line budget).
 */
const CATALOG = ["blockMenu", "slash", "palette"] as const;

export const DIAGRAM_COMMAND_META = [
  {
    id: "mermaid.flowchart",
    label: "Insert Mermaid diagram",
    description: "Flowchart or diagram",
    group: "diagrams",
    keywords: ["mermaid", "flowchart", "graph", "sequence", "chart", "diagram"],
    icon: "type-hierarchy",
    surfaces: CATALOG,
  },
  {
    id: "drawing.insert",
    label: "Insert drawing (Excalidraw)",
    description: "Freeform drawing canvas",
    group: "diagrams",
    keywords: ["excalidraw", "sketch", "whiteboard", "draw", "drawing"],
    icon: "pencil",
    surfaces: CATALOG,
  },
  {
    id: "d2.insert",
    label: "Insert D2 diagram",
    description: "D2 diagram as code",
    group: "diagrams",
    keywords: ["d2", "diagram", "diagrams-as-code", "graph", "text to diagram"],
    icon: "symbol-event",
    surfaces: CATALOG,
  },
  {
    id: "dot.insert",
    label: "Insert Graphviz DOT diagram",
    description: "Graphviz DOT diagram as code",
    group: "diagrams",
    keywords: ["dot", "graphviz", "graph", "diagram", "dot language"],
    icon: "graph-scatter",
    surfaces: CATALOG,
  },
  {
    id: "drawio.insert",
    label: "Insert Draw.io diagram",
    description: "Draw.io diagram as a linked .drawio.svg file",
    group: "diagrams",
    keywords: ["drawio", "draw.io", "diagram", "xml", "diagrams.net"],
    icon: "browser",
    surfaces: CATALOG,
  },
  {
    id: "bpmn.insert",
    label: "Insert BPMN diagram",
    description: "Business process diagram",
    group: "diagrams",
    keywords: ["process", "workflow", "business", "bpmn"],
    icon: "server-process",
    surfaces: CATALOG,
  },
  {
    id: "dmn.insert",
    label: "Insert DMN decision",
    description: "Decision requirements diagram",
    group: "diagrams",
    keywords: ["decision", "decision table", "rules", "dmn"],
    icon: "graph-left",
    surfaces: CATALOG,
  },
  {
    id: "form.insert",
    label: "Insert form",
    description: "Form designer schema",
    group: "diagrams",
    keywords: ["form", "fields", "input", "schema"],
    icon: "symbol-structure",
    surfaces: CATALOG,
  },
] as const;
