/**
 * Shared status pipeline helpers (spec 267): known/hash-fallback tones and
 * Docs mini-sheet filtering/empty copy, used by the host model and webview.
 */
import {
  HOME_DOCS_LIMIT,
  type HomeDocRow,
  type HomePipelineModel,
  type HomeStatusTone,
} from "./payloads/homePayloads";

const TONE_ORDER: readonly HomeStatusTone[] = [
  "neutral",
  "info",
  "accent",
  "success",
  "warning",
  "danger",
];

const KNOWN_TONES: Readonly<Record<string, HomeStatusTone>> = {
  "not started": "neutral",
  todo: "neutral",
  backlog: "neutral",
  planned: "neutral",
  "in progress": "info",
  doing: "info",
  wip: "info",
  active: "info",
  review: "accent",
  "in review": "accent",
  qa: "accent",
  blocked: "danger",
  stuck: "danger",
  "at risk": "danger",
  done: "success",
  complete: "success",
  completed: "success",
  shipped: "success",
  waiting: "warning",
  "on hold": "warning",
  paused: "warning",
};

/** Deterministic fallback tone for a status value outside the known list. */
export function hashStatusTone(value: string): HomeStatusTone {
  let hash = 5381;
  const text = value.trim().toLowerCase();
  for (let i = 0; i < text.length; i++) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) >>> 0;
  }
  return TONE_ORDER[hash % TONE_ORDER.length]!;
}

export function statusTone(value: string | null | undefined): HomeStatusTone {
  if (!value) return "neutral";
  const known = KNOWN_TONES[value.trim().toLowerCase()];
  return known ?? hashStatusTone(value);
}

export function filterPipelineDocs(
  docs: readonly HomeDocRow[],
  filter: string,
): HomeDocRow[] {
  if (filter === "all") return docs.slice(0, HOME_DOCS_LIMIT);
  if (filter === "__missing__") {
    return docs.filter((d) => !d.status?.trim()).slice(0, HOME_DOCS_LIMIT);
  }
  const wanted = filter.toLowerCase();
  return docs
    .filter((d) => d.status?.trim().toLowerCase() === wanted)
    .slice(0, HOME_DOCS_LIMIT);
}

/** Empty-state copy for zero/partial frontmatter and zero docs. */
export function pipelineEmptyText(
  kind: HomePipelineModel["emptyKind"],
): string {
  switch (kind) {
    case "noDocs":
      return "No docs yet.";
    case "noFrontmatter":
      return "No frontmatter yet. Add a status property to start your pipeline.";
    case "noStatus":
      return "No status values yet. Add status to frontmatter to see stages.";
    default:
      return "";
  }
}
