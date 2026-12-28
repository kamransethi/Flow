/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

import type { StoredHeading } from "../../shared/headingUtils";
import type {
  GraphPropertyKind,
  GraphPropertyValue,
} from "../../shared/propertyTypes";

/** A document indexed in the graph */
export interface GraphDocument {
  id: number;
  path: string;
  title: string;
  hash: string;
  indexedAt: number;
  aliases?: string[];
}

/** Result of parsing a single markdown file */
export interface ParsedDocument {
  title: string;
  /** Frontmatter aliases (`aliases` or `alias`); used for wikilink resolution. */
  aliases?: string[];
  links: Array<{
    target: string;
    rawTarget: string;
    linkType: "wikilink" | "markdown";
    lineNumber: number;
    context: string;
    /** Wikilink `#heading` / `#^block` fragment, without the `#`. */
    fragment?: string;
    alias?: string;
    embedded?: boolean;
    /** Frontmatter property key that produced this link; empty/absent in body. */
    propertyKey?: string;
  }>;
  tags: Array<{ tag: string; source: "inline" | "frontmatter" }>;
  properties: Array<{
    key: string;
    value: string;
    raw: string;
    kind: GraphPropertyKind;
    typedValue: GraphPropertyValue;
  }>;
  /** Present when the frontmatter block exists but YAML could not be parsed. */
  frontmatterParse?: "unparseable";
  bodyText: string;
  /** Markdown headings (spec 172); absent for other file types. */
  headings?: StoredHeading[];
  /** Block reference ids (`^id`) defined in this document. */
  blocks?: string[];
}

/** A backlink result for display */
export interface BacklinkEntry {
  sourcePath: string;
  sourceTitle: string;
  context: string;
  lineNumber: number;
  rawTarget: string;
  linkType: "wikilink" | "markdown";
}

/** A search result */
export interface SearchResult {
  path: string;
  title: string;
  snippet: string;
}

// ── Phase 2: Semantic / Hybrid RAG types ──

/** A chunk produced by hierarchical markdown splitting */
export interface Chunk {
  id: number;
  docId: number;
  /** Heading breadcrumb, e.g. "Architecture > Database > Schema" */
  headerPath: string;
  /** The chunk text content */
  content: string;
  /** Approximate token count */
  tokenCount: number;
}
