/**
 * Knowledge-graph query core (ADR 0003): the persisted graph types, doc
 * resolution and every query the MCP server and the Language Model tools
 * answer. vscode-free — enforced by lint:arch `core-graph-boundary`.
 */

export type * from "./types";
export {
  isAbsoluteOsPath,
  normalizeDocParam,
  resolveDoc,
  type ResolveDocResult,
} from "./resolveDoc";
export {
  createSnapshotCache,
  readGraphSnapshot,
  readSearchBodies,
  type GraphFilePaths,
  type LoadedGraph,
} from "./load";
export { findDocs } from "./queries/search";
export { getDoc, getDocWithContent } from "./queries/metadata";
export { getVaultStats, listDocs } from "./queries/workspace";
export {
  comparePropertyRecords,
  compareTypedValues,
  filterDocPathsByProperty,
  getPropertyKeySources,
  getPropertyRecord,
  matchesTypedValue,
  sortDocPathsByProperty,
} from "./queries/typedProperties";
export {
  getDocLinks,
  findIssues,
  ISSUE_KINDS,
  type IssueKind,
} from "./queries/links";
export { getNeighbourhood, getBlastRadius } from "./queries/neighbourhood";
export { getLinkSuggestions, type LinkSuggestion } from "./queries/suggestions";
export {
  findOrphanedDocs,
  findUnlinkedDocs,
  type UnlinkedDoc,
} from "./queries/orphans";
export {
  topK,
  fuseRrf,
  semanticSearch,
  type SemanticSearchResult,
  type SemanticSearchInput,
  type SemanticSource,
} from "./queries/semantic";
export {
  queryReviewComments,
  type ReviewCommentOutput,
  type ReviewCommentsQueryInput,
} from "./queries/reviewComments";
export { docsWithTag, foldTagIndex, foldTags, type FoldedTag } from "./tags";
