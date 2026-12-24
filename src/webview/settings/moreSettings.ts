/**
 * Settings that the Settings panel does not edit itself. Each one gets a row in
 * a "More settings" section on its most related page, with a button that opens
 * the native VS Code settings editor filtered to that key. They are included in
 * search, so no setting is only reachable by knowing it exists.
 */

import type { PageDef } from "./settingsPageTypes";

export interface MoreSettingDef {
  /** Registry key without the `flow.` prefix. */
  key: string;
  label: string;
  description: string;
  /** Page that hosts the row. */
  pageId: string;
  /** Subheading inside the "More settings" section. */
  section: string;
  keywords?: string[];
  /** `textarea` edits the value in the panel; absent rows open the native editor. */
  control?: "textarea";
  /** Visible lines of the textarea. */
  rows?: number;
}

export const MORE_SETTINGS_TITLE = "More settings";

export const MORE_SETTINGS: MoreSettingDef[] = [
  {
    key: "presentationFontSize",
    label: "Presentation text size",
    description:
      "Text size in presentation mode, as a multiple of the editor font size (1.0 to 1.5).",
    pageId: "editor",
    section: "Presentation",
    keywords: ["slides", "zoom"],
  },
  {
    key: "presentationPageWidthPct",
    label: "Presentation slide width",
    description:
      "Slide width in presentation mode, as a percentage of the available width (65 to 100).",
    pageId: "editor",
    section: "Presentation",
    keywords: ["slides"],
  },
  {
    key: "presentationDividerType",
    label: "Presentation slide divider",
    description:
      "How presentation mode splits a document into slides: at horizontal rules, at headings, or not at all.",
    pageId: "editor",
    section: "Presentation",
    keywords: ["slides", "split", "heading"],
  },
  {
    key: "spellCheck.userDictionary",
    label: "Spell-check dictionary",
    description:
      "Words that are never flagged as misspelled. Add domain terms and proper nouns here.",
    pageId: "editor",
    section: "Spell check",
    keywords: ["words", "custom", "user dictionary"],
  },
  {
    key: "spellCheck.ignoreRules.camelCase",
    label: "Ignore camelCase words",
    description: "Skip words such as CodeBlock or getSpeller.",
    pageId: "editor",
    section: "Spell check",
    keywords: ["spelling"],
  },
  {
    key: "spellCheck.ignoreRules.wordsWithDigits",
    label: "Ignore words with digits",
    description: "Skip words such as OAuth2 or v1.",
    pageId: "editor",
    section: "Spell check",
    keywords: ["spelling", "numbers"],
  },
  {
    key: "spellCheck.ignoreRules.allCaps",
    label: "Ignore all-caps words",
    description: "Skip words such as README or HTTPS.",
    pageId: "editor",
    section: "Spell check",
    keywords: ["spelling", "uppercase"],
  },
  {
    key: "linkGuardian.autoFixOnRename",
    label: "Fix links when files are renamed",
    description:
      "When a file or folder is renamed or moved, offer to fix Markdown links to its old path.",
    pageId: "indexer",
    section: "Link guardian",
    keywords: ["link guardian", "rename", "move", "broken links"],
  },
  {
    key: "linkGuardian.warnOnDelete",
    label: "Warn when linked files are deleted",
    description:
      "When a file or folder is deleted, warn if Markdown links still point to it.",
    pageId: "indexer",
    section: "Link guardian",
    keywords: ["link guardian", "delete", "broken links"],
  },
  {
    key: "linkGuardian.headingRenameRepair",
    label: "Fix links when headings are renamed",
    description:
      "When a heading is renamed, offer to fix #anchor links in other files, and warn when a removed heading still has links.",
    pageId: "indexer",
    section: "Link guardian",
    keywords: ["link guardian", "anchor", "heading", "broken links"],
  },
  {
    key: "linkGuardian.ignore",
    label: "Files Link Guardian leaves alone",
    description:
      "One pattern per line, gitignore style (# comment, ! to re-include). Matching notes stay indexed but their links are not reported and never edited.",
    pageId: "indexer",
    section: "Link guardian",
    keywords: [
      "link guardian",
      "ignore",
      "exclude",
      "broken links",
      "gitignore",
    ],
    control: "textarea",
    rows: 8,
  },
];

export function moreSettingsForPage(pageId: string): MoreSettingDef[] {
  return MORE_SETTINGS.filter((item) => item.pageId === pageId);
}

/** Every key a page renders itself or lists under "More settings". */
export function keysWithAHome(pages: PageDef[]): Set<string> {
  const keys = new Set<string>();
  for (const page of pages) {
    for (const group of page.groups) {
      for (const item of group.items) keys.add(item.key);
    }
    for (const extra of page.extraEntries ?? []) keys.add(extra.key);
  }
  for (const item of MORE_SETTINGS) keys.add(item.key);
  return keys;
}
