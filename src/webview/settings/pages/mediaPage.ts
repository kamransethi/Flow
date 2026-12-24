import type { PageDef } from "../settingsPageTypes";

export const mediaPage: PageDef = {
  id: "media",
  label: "Media",
  icon: "file-media",
  title: "Media and attachments",
  description: "Choose where images and attachments are saved.",
  keywords: ["images", "attachments", "files"],
  groups: [
    {
      title: "Storage",
      items: [
        {
          key: "mediaPathBase",
          label: "Storage location",
          description: "Where to save images and attachments.",
          type: "select",
          options: [
            { value: "relativeToDocument", label: "Relative to document" },
            {
              value: "sameNameFolder",
              label: "Same-name folder",
            },
            { value: "workspaceFolder", label: "Workspace folder" },
          ],
        },
        {
          key: "mediaPath",
          label: "Media subfolder",
          description:
            "Subfolder name for media files (only used with relative/workspace storage).",
          type: "text",
          placeholder: "media",
        },
      ],
    },
    {
      title: "Image handling",
      items: [
        {
          key: "imageResize.skipWarning",
          label: "Skip resize warning",
          description: "Don't warn when resizing large images.",
          type: "toggle",
        },
      ],
    },
  ],
};
