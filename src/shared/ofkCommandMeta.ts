/** Editor command metadata for OpenFlowKit (spec 168). */
/** Checked by the `satisfies` in editorCommandMeta.ts (no import: avoids a cycle). */

export const OFK_COMMAND_META = [
  {
    id: "ofk.canvas",
    label: "Insert OpenFlowKit canvas",
    description: "Create and embed an editable OpenFlowKit canvas file",
    group: "diagrams",
    keywords: [
      "canvas",
      "openflowkit",
      "ofk",
      "diagram",
      "architecture",
      "draw",
    ],
    icon: "preview",
    surfaces: ["blockMenu", "slash", "palette"],
  },
  {
    id: "ofk.architecture",
    label: "Insert architecture diagram (OpenFlowKit)",
    description: "Diagram as code: architecture, flowchart, sequence and more",
    group: "diagrams",
    keywords: ["ofk", "openflowkit", "architecture", "c4", "diagram"],
    icon: "server-environment",
    surfaces: ["blockMenu", "slash", "palette"],
  },
  {
    id: "codeBlock.ofk",
    label: "OpenFlowKit code block",
    description: "Empty OpenFlowKit source block",
    group: "turnInto",
    keywords: ["code", "ofk", "openflowkit", "diagram"],
    icon: "server-environment",
    surfaces: ["toolbar"],
    contexts: ["text"],
  },
] as const;
