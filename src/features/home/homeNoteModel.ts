/**
 * homeNoteModel.ts: the "Note" tab of Flow Home (spec 160), built from plain
 * inputs. Pure: the host reads the database, Link Health and the status state
 * (homeSources.ts) and passes the results in.
 */

import type { WritingStatus } from "../../services/flowStatusState";
import type {
  HomeNeighbour,
  HomeNoteModel,
  HomeProblem,
  HomeRow,
} from "../../shared/payloads/homePayloads";
import { isPlaceholderTarget } from "../../shared/placeholderLinks";
import { LINK_HEALTH_COMMANDS } from "../flow/linkGuardian/linkHealthCommands";
import {
  describeIssue,
  displayTarget,
  issueKey,
  type LinkIssue,
} from "../../core/graph/linkHealthModel";
import { STATUS_COMMANDS } from "../flowStatusModel";
import { computeWritingRows } from "../writingRows";
import {
  registerCommand,
  toHomeRow,
  toNoteRef,
  type ActionRegistry,
} from "./homeRows";

export const MAX_NEIGHBOURS = 12;
export const MAX_RELATED = 5;
const FIX_ALL_LINKS_COMMAND = "flow.fixCurrentFileLinks";
const SHOW_IN_GRAPH_COMMAND = "flow.showInGraph";

export interface NoteLink {
  workspacePath: string;
  /** Workspace-relative, `/`-separated. */
  path: string;
  title: string;
  /** How many links join it to the active note (default 1). */
  weight?: number;
}

export interface OutgoingLink {
  target: string;
  /** The note the link resolves to; null when it resolves to nothing. */
  ref: NoteLink | null;
  weight?: number;
}

export interface NoteModelInput {
  kind: HomeNoteModel["kind"];
  /** The active note; required for kind "note". */
  note?: NoteLink & { folder: string; tags: string[] };
  graphKind: "ok" | "off" | "indexing";
  backlinks: NoteLink[];
  outgoing: OutgoingLink[];
  /** Notes in the index with their tags; related candidates are picked from these. */
  taggedNotes: (NoteLink & { tags: string[] })[];
  /** Broken and ambiguous links in the active note (Link Health). */
  issues: LinkIssue[];
  /** How many fix candidates each issue has, by `issueKey`; missing counts as 0. */
  candidateCounts?: Record<string, number>;
  writing: WritingStatus;
  ignored: boolean;
}

const same = (a: NoteLink, b: NoteLink) =>
  a.workspacePath === b.workspacePath && a.path === b.path;
const noteKey = (n: NoteLink) => `${n.workspacePath}\u0000${n.path}`;
const stem = (p: string) => p.replace(/\.md$/i, "");
const baseStem = (p: string) => stem(p.slice(p.lastIndexOf("/") + 1));

function toggleRows(
  writing: WritingStatus,
  registry: ActionRegistry,
): HomeNoteModel["toggles"] {
  const rows = computeWritingRows(writing);
  const pick = (id: string, fallback: string): HomeRow => {
    const row = rows.find((r) => r.id === id);
    return row
      ? toHomeRow(row, registry, "writing")
      : { id: `writing:${id}`, label: fallback };
  };
  return {
    spell: pick("spellCheck", "Spell check"),
    dictionary: pick("userDictionary", "User dictionary"),
    markdown: pick("markdownSyntax", "Markdown syntax"),
  };
}

/** One broken or ambiguous link as a row with fix and open actions. */
export function toHomeProblem(
  issue: LinkIssue,
  candidateCounts: Record<string, number> | undefined,
  registry: ActionRegistry,
): HomeProblem {
  const key = issueKey(issue);
  return {
    key,
    kind: issue.kind,
    target: displayTarget(issue),
    line: issue.line,
    description: describeIssue(issue),
    fixActionId: registerCommand(
      registry,
      `fix:${key}`,
      LINK_HEALTH_COMMANDS.fixLink,
      issue,
    ),
    openActionId: registerCommand(
      registry,
      `issue:${key}`,
      LINK_HEALTH_COMMANDS.openLink,
      issue,
    ),
    candidates:
      issue.kind === "ambiguous"
        ? issue.candidates.length
        : (candidateCounts?.[key] ?? 0),
  };
}

/** Merges backlinks and outgoing links into one weighted neighbour list. */
function neighbours(
  input: NoteModelInput,
  registry: ActionRegistry,
): HomeNeighbour[] {
  const merged = new Map<string, HomeNeighbour>();
  const add = (link: NoteLink, dir: "in" | "out", isBroken: boolean) => {
    const key = noteKey(link);
    const weight = link.weight ?? 1;
    const prev = merged.get(key);
    if (prev) {
      prev.weight += weight;
      if (prev.direction !== dir) prev.direction = "both";
      return;
    }
    merged.set(key, {
      ...toNoteRef(registry, link),
      direction: dir,
      broken: isBroken,
      weight,
    });
  };
  for (const b of input.backlinks) add(b, "in", false);
  for (const o of input.outgoing) {
    if (o.ref)
      add({ ...o.ref, weight: o.weight ?? o.ref.weight }, "out", false);
    else if (input.note && !isPlaceholderTarget(o.target)) {
      add(
        {
          workspacePath: input.note.workspacePath,
          path: o.target,
          title: o.target,
          weight: o.weight,
        },
        "out",
        true,
      );
    }
  }
  return [...merged.values()].sort(
    (a, b) => b.weight - a.weight || a.title.localeCompare(b.title),
  );
}

function relatedNotes(
  input: NoteModelInput,
  note: NoteLink & { tags: string[] },
  registry: ActionRegistry,
): HomeNoteModel["related"] {
  const linked = new Set<string>();
  for (const l of input.backlinks) linked.add(noteKey(l));
  for (const o of input.outgoing) if (o.ref) linked.add(noteKey(o.ref));
  const tags = new Set(note.tags);
  const candidates = input.taggedNotes.filter(
    (n) =>
      !same(n, note) &&
      !linked.has(noteKey(n)) &&
      n.tags.some((t) => tags.has(t)),
  );
  const stems = new Map<string, number>();
  for (const n of input.taggedNotes) {
    stems.set(baseStem(n.path), (stems.get(baseStem(n.path)) ?? 0) + 1);
  }
  return candidates.slice(0, MAX_RELATED).map((n) => ({
    ...toNoteRef(registry, n),
    linkPath:
      (stems.get(baseStem(n.path)) ?? 0) > 1 ? stem(n.path) : baseStem(n.path),
  }));
}

function emptyModel(
  input: NoteModelInput,
  registry: ActionRegistry,
): HomeNoteModel {
  return {
    kind: input.kind,
    linkedFrom: [],
    linksTo: [],
    related: [],
    problems: [],
    placeholders: [],
    toggles: toggleRows(input.writing, registry),
    openGraphActionId: registerCommand(
      registry,
      "openGraph",
      STATUS_COMMANDS.openGraph,
    ),
    problemCount: 0,
  };
}

export function buildNoteModel(
  input: NoteModelInput,
  registry: ActionRegistry,
): HomeNoteModel {
  const model = emptyModel(input, registry);
  const note = input.note;
  if (input.kind !== "note" || !note) return model;

  const ref = toNoteRef(registry, note);
  const stats = input.writing.note;
  model.title = note.title;
  model.folder = note.folder;
  model.tags = note.tags;
  if (stats) {
    model.words = stats.words;
    model.readingTime = stats.readingTime;
    if (stats.selectedWords !== undefined) {
      model.selectedWords = stats.selectedWords;
    }
    model.statsActionId = registerCommand(
      registry,
      "stats",
      STATUS_COMMANDS.showDetailedStats,
    );
  }

  const all = neighbours(input, registry);
  model.graph = {
    kind: input.graphKind,
    centre: ref,
    neighbours: all.slice(0, MAX_NEIGHBOURS),
    total: all.length,
  };
  model.linkedFrom = input.backlinks.map((b) => toNoteRef(registry, b));
  model.linksTo = all.filter((n) => n.direction !== "in");
  model.related = relatedNotes(input, note, registry);
  model.showInGraphActionId = registerCommand(
    registry,
    "showInGraph",
    SHOW_IN_GRAPH_COMMAND,
  );

  if (input.ignored) {
    model.ignored = true;
    return model;
  }
  const placeholders = input.issues.filter((i) =>
    isPlaceholderTarget(i.target),
  );
  const real = input.issues.filter((i) => !isPlaceholderTarget(i.target));
  model.placeholders = placeholders.map((i) => ({
    target: i.target,
    line: i.line,
  }));
  model.problems = real.map((i) =>
    toHomeProblem(i, input.candidateCounts, registry),
  );
  model.problemCount = real.length;
  if (real.length > 0) {
    model.repairAllActionId = registerCommand(
      registry,
      "repairAll",
      FIX_ALL_LINKS_COMMAND,
    );
  }
  return model;
}
