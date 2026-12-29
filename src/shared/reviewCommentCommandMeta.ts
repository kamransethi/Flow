/**
 * Editor command metadata for review comments (spec 203), kept beside
 * editorCommandMeta.ts to keep that file within its line budget. Typed by the
 * parent table's `satisfies EditorCommandMeta[]` (no import back = no cycle).
 */

const CATALOG = ["blockMenu", "slash", "palette"] as const;

export const REVIEW_COMMENT_COMMAND_META = [
  {
    id: "reviewComment.insert",
    label: "Add review comment",
    description: "Annotate text or a block with a review comment",
    group: "block",
    keywords: ["comment", "review", "annotation", "note", "feedback"],
    icon: "comment-discussion",
    surfaces: CATALOG,
    slashRange: "self",
  },
  {
    id: "reviewComment.edit",
    label: "Edit review comment",
    description: "Change the focused review comment",
    group: "block",
    keywords: ["comment", "review", "edit", "change"],
    icon: "edit",
    surfaces: ["palette"],
  },
  {
    id: "reviewComment.resolve",
    label: "Resolve review comment",
    description: "Delete the focused review comment",
    group: "block",
    keywords: ["comment", "review", "resolve", "delete", "remove"],
    icon: "check",
    surfaces: ["palette"],
    danger: true,
  },
  {
    id: "reviewComment.next",
    label: "Next review comment",
    description: "Move focus to the next review comment",
    group: "block",
    keywords: ["comment", "review", "next", "jump"],
    icon: "chevron-down",
    surfaces: ["palette"],
  },
  {
    id: "reviewComment.previous",
    label: "Previous review comment",
    description: "Move focus to the previous review comment",
    group: "block",
    keywords: ["comment", "review", "previous", "jump"],
    icon: "chevron-up",
    surfaces: ["palette"],
  },
  {
    id: "reviewComment.copyPrompt",
    label: "Copy review comment prompt",
    description: "Copy the agent handoff prompt for this document",
    group: "block",
    keywords: ["comment", "review", "agent", "prompt", "copy", "clipboard"],
    icon: "comment-discussion-quote",
    surfaces: ["palette"],
  },
] as const;
