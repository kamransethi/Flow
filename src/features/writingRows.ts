/**
 * writingRows.ts: pure rows of the Writing view (spec 125) for a WritingStatus.
 * Shared by the Writing tree view and the Flow Home note tab (spec 160).
 */

import type { WritingStatus } from "../services/flowStatusState";
import { skillActionLabel, STATUS_COMMANDS } from "./flowStatusModel";

export interface WritingRow {
  id: string;
  label: string;
  description?: string;
  tooltip?: string;
  icon: string;
  command?: { command: string; title: string; arguments?: unknown[] };
}

function count(n: number): string {
  return n.toLocaleString("en-US");
}

/** Pure: the rows the Writing view shows for `writing`. */
export function computeWritingRows(writing: WritingStatus): WritingRow[] {
  const rows: WritingRow[] = [];
  const note = writing.note;

  if (note) {
    rows.push(
      {
        id: "words",
        label: "Words",
        description:
          note.selectedWords !== undefined
            ? `${count(note.selectedWords)} selected of ${count(note.words)}`
            : count(note.words),
        tooltip: `${note.fileName}: ${count(note.words)} words, ${count(note.characters)} characters`,
        icon: "pencil",
        command: {
          command: STATUS_COMMANDS.showDetailedStats,
          title: "Show detailed stats",
        },
      },
      {
        id: "readingTime",
        label: "Reading time",
        description: `~${note.readingTime} min`,
        icon: "clock",
      },
    );
  } else {
    rows.push({
      id: "noNote",
      label: "No Markdown note open",
      description: "Open a note to see its stats",
      icon: "info",
    });
  }

  rows.push(
    {
      id: "spellCheck",
      label: "Spell check",
      description: writing.spellCheckEnabled
        ? `On · ${writing.spellCheckLanguage}`
        : "Off",
      tooltip: writing.spellCheckEnabled
        ? "Click to turn spell check off"
        : "Click to turn spell check on",
      icon: writing.spellCheckEnabled ? "check" : "circle-slash",
      command: {
        command: STATUS_COMMANDS.toggleSpellCheck,
        title: "Toggle spell check",
      },
    },
    {
      id: "userDictionary",
      label: "User dictionary",
      description: `${count(writing.userDictionaryCount)} ${writing.userDictionaryCount === 1 ? "word" : "words"}`,
      tooltip: "Open the user dictionary",
      icon: "book",
      command: {
        command: STATUS_COMMANDS.openUserDictionary,
        title: "Open user dictionary",
      },
    },
  );

  if (note) {
    if (!writing.markdownValidationEnabled) {
      rows.push({
        id: "markdownSyntax",
        label: "Markdown syntax",
        description: "Checks off",
        icon: "circle-slash",
      });
    } else if (writing.markdownProblems > 0) {
      rows.push({
        id: "markdownSyntax",
        label: "Markdown syntax",
        description: `${count(writing.markdownProblems)} ${writing.markdownProblems === 1 ? "problem" : "problems"}`,
        tooltip: "Show them in the Problems panel",
        icon: "warning",
        command: {
          command: STATUS_COMMANDS.showProblems,
          title: "Show problems",
        },
      });
    } else {
      rows.push({
        id: "markdownSyntax",
        label: "Markdown syntax",
        description: "No problems",
        icon: "pass",
      });
    }
  }

  const skillAction = skillActionLabel(writing);
  switch (writing.skill) {
    case "missing":
    case "outdated":
      rows.push({
        id: "agentSkill",
        label: "Agent skill",
        description: `${writing.skill === "missing" ? "Missing" : "Outdated"} · ${skillAction}`,
        tooltip: `Write the ${writing.skillName} skill into the repository so AI agents pick it up`,
        icon: "sparkle",
        command: {
          command: STATUS_COMMANDS.addSkill,
          title: skillAction ?? "",
          arguments: [writing.skillName],
        },
      });
      break;
    case "current":
      rows.push({
        id: "agentSkill",
        label: "Agent skill",
        description: `Up to date · ${writing.skillLabel}`,
        icon: "pass",
      });
      break;
    case "not-applicable":
      break;
  }

  rows.push({
    id: "skillsLibrary",
    label: "Skills library",
    description: "Find more skills",
    tooltip: "Browse skill rankings by category and add them for your agent",
    icon: "library",
    command: {
      command: STATUS_COMMANDS.openSkillsLibrary,
      title: "Browse skills library",
    },
  });

  return rows;
}
