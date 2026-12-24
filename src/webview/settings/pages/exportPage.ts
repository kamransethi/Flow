import type { PageDef } from "../settingsPageTypes";

export const exportPage: PageDef = {
  id: "export",
  label: "Export",
  icon: "export",
  title: "Export and conversion",
  description: "Set the tools used to export documents.",
  keywords: ["pdf", "chrome", "chromium", "docx", "markitdown", "images"],
  groups: [
    {
      title: "Document conversion",
      items: [
        {
          key: "conversion.extractEmbeddedMedia",
          label: "Keep images when converting to Markdown",
          description:
            "Convert to Markdown saves each image of a .docx, .pptx or other document to the media folder " +
            "(set under Media) and links it from the new file. When off, images are dropped.",
          type: "toggle",
        },
      ],
    },
    {
      title: "PDF export",
      items: [
        {
          key: "chromePath",
          label: "Chrome path",
          description:
            "Path to Google Chrome or Chromium for PDF export. Leave empty to auto-detect.",
          type: "path",
          pathType: "file",
          placeholder: "Auto-detect",
        },
      ],
    },
  ],
};
