/**
 * Persisted knowledge-graph formats (ADR 0003): `graph.json` and
 * `search.json`, written by the host's GraphDatabase and read by the
 * standalone MCP server and the Language Model tools. Pure data — no
 * dependencies — so both processes share one definition (ADR 0003).
 */

import type { GraphPropertyRecord } from "../../shared/propertyTypes";

export interface GraphOutgoingLink {
  /** Resolved vault-relative path, or null when the target is unresolved. */
  to: string | null;
  /** Normalized link target (the wikilink title or markdown href). */
  target: string;
  /** The target as written in the source. Older graphs omit it. */
  rawTarget?: string;
  /** Older graphs omit it; readers treat a missing value as "wikilink". */
  linkType?: "wikilink" | "markdown";
  /** Wikilink `#heading` / `#^block` fragment, without the `#`. */
  fragment?: string;
  /** Wikilink display label after `|`. */
  alias?: string;
  /** True for `![[...]]` embeds. */
  embedded?: boolean;
  /** Frontmatter property key that produced this link (empty in body). */
  propertyKey?: string;
  text: string;
  line: number;
}

export interface GraphIncomingLink {
  from: string;
  text: string;
  line: number;
}

export interface GraphDocument {
  title: string;
  hash: string;
  indexed: string;
  /** Frontmatter aliases (`aliases` or `alias`); graphs before v10 omit it. */
  aliases?: string[];
  tags: string[];
  /** Where each tag came from. Graphs written before v8 omit it. */
  tagSources?: Record<string, "inline" | "frontmatter">;
  properties: Record<string, string>;
  /**
   * Raw + typed frontmatter properties (schema v12). Graphs written before
   * v12 omit it and carry `legacyProperties: true` when loaded; legacy
   * readers keep reading `properties` above.
   */
  typedProperties?: Record<string, GraphPropertyRecord>;
  /** Explicit marker for a string-only graph loaded before the v12 reparse. */
  legacyProperties?: true;
  /** Set when the note has a frontmatter block whose YAML could not be parsed. */
  frontmatterParse?: "unparseable";
  outgoing: GraphOutgoingLink[];
  incoming: GraphIncomingLink[];
  /** Markdown headings in document order (spec 172), `line` 0-based. Graphs
   * written before spec 172, and non-Markdown files, omit it. */
  headings?: Array<{ level: number; text: string; slug: string; line: number }>;
  /** Block reference ids (`^id`) defined in the document. */
  blocks?: string[];
}

export interface GraphBrokenLink {
  from: string;
  target: string;
  line: number;
  text: string;
  /** Why it is broken. Graphs written before v8 omit it. */
  reason?: "unresolved-wikilink" | "missing-file" | "missing-heading";
  linkType?: "wikilink" | "markdown";
}

/** A wikilink whose name matches several notes (resolved to the nearest). */
export interface GraphAmbiguousLink {
  from: string;
  target: string;
  line: number;
  text: string;
  candidates: string[];
  chosen?: string;
}

/** The contents of `graph.json`. */
export interface GraphSnapshot {
  meta: {
    version: number;
    generator: string;
    workspace: string;
    generated: string;
    documentCount: number;
    linkCount: number;
    brokenLinkCount: number;
    tagCount: number;
    orphanCount: number;
    /** Graphs written before v8 omit it. */
    ambiguousLinkCount?: number;
  };
  /** Keyed by vault-relative path. */
  documents: Record<string, GraphDocument>;
  tagIndex: Record<string, string[]>;
  orphans: string[];
  brokenLinks: GraphBrokenLink[];
  /** Graphs written before v8 omit it. */
  ambiguousLinks?: GraphAmbiguousLink[];
  /**
   * The Link Guardian ignore list (setting text) at the last save; absent in
   * older graphs, which readers treat as an empty list (spec 155).
   */
  linkGuardianIgnore?: string;
}

export interface SearchChunk {
  headerPath: string;
  content: string;
  tokenCount: number;
}

/** The contents of `search.json`. */
export interface SearchSnapshot {
  version: number;
  documents: Record<string, { body: string; chunks: SearchChunk[] }>;
}

/** Document bodies keyed by vault-relative path, as the queries consume them. */
export type SearchBodies = Record<string, string>;
