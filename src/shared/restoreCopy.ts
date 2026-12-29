/**
 * Plain user-facing copy for restoring a past version and undoing the last
 * share (spec 244). Shared by host actions and the webview so the wording and
 * the copy guard stay in one place; no Git or terminal vocabulary.
 */

export const RESTORE_UNDO_COPY = {
  restoreLabel: "Restore this version",
  restoring: "Restoring version…",
  restoredNotice:
    "Version restored. Save & share when you are ready to share it.",
  undoLabel: "Undo",
  undoneNotice: "Restore undone.",
  undoShareLabel: "Undo last share",
  undoShareReady:
    "Undo puts the previous version back in your files. Save & share to share the undo.",
  restoringShare: "Putting the previous version back…",
  restorePastLabel: "Restore a past version",
  askForHelp:
    "Your work is saved on this device. Ask whoever helps with this workspace for help, and share the Flow log if they need it.",
  emptyVersion: "That version has no text for this note.",
  restoreFailed: "Couldn't restore that version. Your work is safe here.",
  undoShareFailed:
    "Couldn't put the previous version back. Your work is safe here.",
  busy: "Another share is still finishing. Try again in a moment.",
  unsafeUndo: {
    notOwn: "The last shared change was made by someone else.",
    notLatest: "New team changes arrived after your last share.",
    localPending: "You have unshared changes. Save them first.",
    conflict: "Finish the current choice first.",
    unavailable: "Undo isn't available for this workspace right now.",
  },
} as const;
