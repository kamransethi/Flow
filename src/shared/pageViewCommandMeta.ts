export const PAGE_VIEW_COMMAND_META = {
  id: "view.pageView" as const,
  label: "Page view",
  description: "Stack authored pages on the desk and export with page breaks",
  group: "view" as const,
  keywords: ["page", "pages", "view", "print", "pdf", "word", "export"],
  icon: "note",
  surfaces: ["toolbar"] as Array<"toolbar">,
};
