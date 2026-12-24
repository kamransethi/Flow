import type { PageDef } from "../settingsPageTypes";

export const importPage: PageDef = {
  id: "import",
  label: "Import",
  icon: "cloud-download",
  title: "Import and paste",
  description:
    "Control how external content is cleaned up when pasted into the editor.",
  keywords: ["paste", "html", "table"],
  groups: [
    {
      title: "Nested tables",
      items: [
        {
          key: "paste.extractNestedTables",
          label: "Extract nested tables",
          description:
            "When pasting HTML that contains nested tables, automatically lift each sub-table " +
            "out of its cell and insert it as a linked section below the outer table. " +
            "GFM pipe tables do not support nesting — without this, nested tables are silently flattened or dropped.",
          type: "toggle",
        },
        {
          key: "paste.aiNameExtractedTables",
          label: "Name extracted tables with AI",
          description:
            "Use the AI model configured in Settings → AI to generate a short descriptive title " +
            'for each extracted table (e.g. "Quarterly Revenue" instead of "Table 1"). ' +
            'Falls back to a column-header heuristic (e.g. "Name / Value") when the AI call ' +
            "times out, and to the plain numbered label when the table has no headers.",
          type: "toggle",
          conditionalOn: { key: "paste.extractNestedTables", value: true },
          requires: "aiText",
          disabledReason: "Needs an AI provider. Choose one in AI.",
        },
      ],
    },
  ],
};
