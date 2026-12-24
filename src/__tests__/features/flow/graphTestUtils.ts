import type {
  GraphOutgoingLink,
  GraphProjectionContext,
  GraphProjectionDb,
} from "../../../features/flow/graphProjection";
import type { MarkdownLinkRecord } from "../../../core/graph/brokenLinkQuery";

export function createMockProjectionDb(args: {
  docs: Array<{ path: string; title: string }>;
  links: Record<string, GraphOutgoingLink[]>;
  tags?: Record<string, string[]>;
  markdownLinks?: MarkdownLinkRecord[];
  properties?: Record<string, Array<{ key: string; value: string }>>;
}): GraphProjectionDb {
  return {
    getAllDocuments: () => args.docs,
    getOutgoingLinks: (docPath: string) => args.links[docPath] ?? [],
    getTagsForDocument: (docPath: string) => args.tags?.[docPath] ?? [],
    ...(args.properties
      ? {
          getPropertiesForDocument: (docPath: string) =>
            args.properties?.[docPath] ?? [],
        }
      : {}),
    getAllMarkdownLinks: () => args.markdownLinks ?? [],
  };
}

export function createProjectionContext(
  workspacePath: string,
  docs: Array<{ path: string; title: string }>,
  links: Record<string, GraphOutgoingLink[]>,
  tags?: Record<string, string[]>,
  markdownLinks?: MarkdownLinkRecord[],
  properties?: Record<string, Array<{ key: string; value: string }>>,
): GraphProjectionContext {
  return {
    workspacePath,
    db: createMockProjectionDb({
      docs,
      links,
      tags,
      markdownLinks,
      properties,
    }),
  };
}
