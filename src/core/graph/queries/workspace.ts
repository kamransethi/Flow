import * as fs from "fs";
import * as path from "path";
import type { GraphSnapshot } from "../types";
import { docsWithTag, foldTagIndex } from "../tags";
import {
  getPropertyRecord,
  matchesTypedValue,
  sortDocPathsByProperty,
} from "./typedProperties";

/** flow_vault_overview; `include` adds `tagList` and/or `propertyList`. */
export function getVaultStats(graph: GraphSnapshot, input?: unknown): unknown {
  const include = (input as { include?: unknown } | undefined)?.include;
  const wants = (k: string) => Array.isArray(include) && include.includes(k);
  return {
    documents: graph.meta.documentCount,
    links: graph.meta.linkCount,
    tags: graph.meta.tagCount,
    properties: Object.values(graph.documents).reduce(
      (sum, d) => sum + Object.keys(d.properties).length,
      0,
    ),
    orphanDocuments: graph.meta.orphanCount,
    brokenLinks: graph.meta.brokenLinkCount,
    linkDensity:
      graph.meta.documentCount > 0
        ? Number((graph.meta.linkCount / graph.meta.documentCount).toFixed(3))
        : 0,
    generatedAt: graph.meta.generated,
    ...(wants("tags") ? { tagList: listTags(graph) } : {}),
    ...(wants("properties") ? { propertyList: listProperties(graph) } : {}),
    ...(wants("context")
      ? { context: vaultContext(graph, workspaceOf(input)) }
      : {}),
  };
}

function workspaceOf(input: unknown): string {
  const value = (input as { workspace?: unknown } | undefined)?.workspace;
  return typeof value === "string" ? value : "";
}

function vaultContext(graph: GraphSnapshot, workspace: string): unknown {
  let instructions: { path: string; content: string } | null = null;
  if (workspace) {
    try {
      instructions = {
        path: "AGENTS.md",
        content: fs.readFileSync(path.join(workspace, "AGENTS.md"), "utf8"),
      };
    } catch {
      instructions = null;
    }
  }
  const folderCounts = new Map<string, number>();
  const recent: Array<{
    path: string;
    title: string;
    type: string | null;
    mtimeMs: number;
  }> = [];
  for (const [rel, doc] of Object.entries(graph.documents)) {
    if (!/\.(md|markdown)$/i.test(rel)) continue;
    const base = path.basename(rel).toLowerCase();
    if (base === "agents.md" || base === "claude.md") continue;
    const slash = rel.indexOf("/");
    const folder = slash >= 0 ? rel.slice(0, slash) : ".";
    folderCounts.set(folder, (folderCounts.get(folder) ?? 0) + 1);
    let mtimeMs = 0;
    if (workspace) {
      try {
        mtimeMs = fs.statSync(path.join(workspace, rel)).mtimeMs;
      } catch {
        mtimeMs = 0;
      }
    }
    const props = doc.properties ?? {};
    const type =
      typeof props.type === "string"
        ? props.type
        : typeof props.is_a === "string"
          ? props.is_a
          : null;
    recent.push({ path: rel, title: doc.title, type, mtimeMs });
  }
  return {
    instructions,
    folders: [...folderCounts.entries()]
      .map(([folderPath, documents]) => ({
        path: folderPath,
        documents,
      }))
      .sort((a, b) => a.path.localeCompare(b.path)),
    recentDocs: recent
      .sort((a, b) => b.mtimeMs - a.mtimeMs || a.path.localeCompare(b.path))
      .slice(0, 20),
  };
}

/**
 * flow_list_docs: every doc, or those with `tag` and/or frontmatter
 * `property` (optionally containing `value`, case-insensitive). `total`
 * counts all matches before paging.
 */
export function listDocs(graph: GraphSnapshot, input: unknown): unknown {
  const body = (input ?? {}) as Record<string, unknown>;
  const limit = Math.max(1, Math.floor(Number(body.limit) || 50));
  const offset = Math.max(0, Math.floor(Number(body.offset) || 0));
  const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const tag = text(body.tag).replace(/^#/, "") || null;
  const property = text(body.property) || null;
  const value =
    typeof body.value === "string"
      ? body.value.trim() || null
      : body.value === undefined || body.value === null
        ? null
        : body.value;
  const sort = text(body.sort) || null;
  const order = text(body.order).toLowerCase() === "desc" ? "desc" : "asc";

  const propertyKey = (props: Record<string, string>): string | undefined => {
    if (!property) return undefined;
    if (Object.prototype.hasOwnProperty.call(props, property)) return property;
    const wanted = property.toLowerCase();
    return Object.keys(props).find((k) => k.toLowerCase() === wanted);
  };

  let paths = tag
    ? docsWithTag(graph, tag).paths
    : Object.keys(graph.documents).sort();
  if (property) {
    paths = paths.filter((p) => {
      const doc = graph.documents[p];
      if (!doc) return false;
      const props = doc.properties ?? {};
      const record = getPropertyRecord(doc, property);
      if (!record) return false;
      if (value === null) return true;
      // Typed documents match by real type (exact); legacy graphs keep the
      // old case-insensitive substring behaviour.
      if (doc.typedProperties) {
        return matchesTypedValue(record, value);
      }
      const key = propertyKey(props);
      const v = key === undefined ? undefined : props[key];
      return (
        v !== undefined && v.toLowerCase().includes(String(value).toLowerCase())
      );
    });
  }
  if (sort) paths = sortDocPathsByProperty(graph, sort, order);

  const results = paths.slice(offset, offset + limit).map((p) => {
    const props = graph.documents[p]?.properties ?? {};
    const key = propertyKey(props);
    return {
      path: p,
      title: graph.documents[p]?.title ?? "",
      ...(property
        ? { value: key === undefined ? undefined : props[key] }
        : {}),
    };
  });
  return {
    total: paths.length,
    limit,
    offset,
    filter: { tag, property, value, ...(sort ? { sort, order } : {}) },
    results,
  };
}

function listTags(graph: GraphSnapshot): unknown {
  return [...foldTagIndex(graph).values()]
    .map(({ tag, paths }) => ({ tag, count: paths.length }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

function listProperties(graph: GraphSnapshot): unknown {
  const keys = new Map<string, { count: number; values: Set<string> }>();
  for (const doc of Object.values(graph.documents)) {
    for (const [key, value] of Object.entries(doc.properties)) {
      if (!keys.has(key)) keys.set(key, { count: 0, values: new Set() });
      const entry = keys.get(key)!;
      entry.count++;
      entry.values.add(value);
    }
  }
  return [...keys.entries()]
    .map(([key, { count, values }]) => ({
      key,
      count,
      values: [...values].slice(0, 10).join(", "),
    }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}
