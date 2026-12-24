export interface WikilinkNote {
  identifier: string; // shortest unambiguous id (filename stem)
  title: string; // first H1 or filename
  fsPath: string; // full path
  aliases: string[]; // frontmatter aliases (`aliases` or `alias`)
  blocks?: string[]; // block ids (`^id`) defined in the note
  sections: { label: string; level: number }[]; // headings of the note
  /** Optional display alias retained from a typed `[[target|label]]` query. */
  label?: string;
}

export interface WikilinkReferences {
  total: number;
  sources: Array<{ path: string; title: string }>;
}
