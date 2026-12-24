/** Command ids of Link Health. Pure, so the Home snapshot model can import them without `vscode`. */
export const LINK_HEALTH_COMMANDS = {
  rescan: "flow.linkHealth.rescan",
  showIssues: "flow.linkHealth.showIssues",
  fixLink: "flow.linkHealth.fixLink",
  openLink: "flow.linkHealth.openLink",
  auditStart: "flow.audit.start",
  showAllBrokenLinks: "flow.fixBrokenLinks",
} as const;
