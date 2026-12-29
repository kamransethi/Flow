/** Command ids that write the Flow agent skills. Pure, shared by the status bar and Home. */
export const ADD_SKILL_COMMAND = "flow.agentMarkdown.addSkill";
/** Spec 158: writes the `flow-presentation` skill the same way. */
export const ADD_PRESENTATION_SKILL_COMMAND =
  "flow.agentMarkdown.addPresentationSkill";
/** Skills tab actions of Flow Home (spec 162). Palette: addSource and updateAll only. */
export const SKILLS_COMMANDS = {
  updateAll: "flow.skills.updateAll",
  addSource: "flow.skills.addSource",
  removeSource: "flow.skills.removeSource",
  signIn: "flow.skills.signIn",
  requestAccess: "flow.skills.requestAccess",
  openInstalled: "flow.skills.openInstalled",
  refresh: "flow.skills.refresh",
} as const;

export const OPEN_SKILLS_LIBRARY_COMMAND = "flow.skills.openLibrary";

/** Argument of `openInstalled`: the Installed view filter to open. */
export type InstalledFilterArg = "workspace" | "global" | "updates";
/** Folder names of the two Flow skills in the bundled `skills/` catalog. */
export const SKILL_NAMES = {
  markdown: "flow-markdown",
  presentation: "flow-presentation",
} as const;
