/**
 * Pure delete+create → move correlation for the link-integrity pipeline
 * (spec 202 FR-001). No vscode imports: the host feeds watcher events and a
 * wall clock, and flushes decisions when the correlation window closes.
 *
 * Matching is by content hash and unique: a hash with more than one pending
 * delete or create is left unpaired so ambiguous cases fall through to the
 * report path instead of being guessed. Bursts above the pending-delete cap
 * stop pairing and emit one `bulk` decision so bulk changes (branch switches,
 * syncs) defer to normal re-indexing.
 */

export const DEFAULT_CORRELATION_WINDOW_MS = 2000;
export const DEFAULT_BURST_CAP = 200;

export type MoveCorrelatorEvent =
  | { kind: "deleted"; path: string; hash: string }
  | { kind: "created"; path: string; hash: string };

export type CorrelatorDecision =
  | { kind: "move"; oldPath: string; newPath: string; isDirectory?: boolean }
  | { kind: "delete"; path: string; hash: string }
  | { kind: "create"; path: string }
  | { kind: "bulk" };

export interface MoveCorrelatorOptions {
  /** How long a delete/create waits for its counterpart. Default 2 s. */
  windowMs?: number;
  /** Pending deletes above this switch to bulk mode. Default 200. */
  burstCap?: number;
  /** Injectable wall clock for tests. */
  now?: () => number;
}

interface PendingDelete {
  path: string;
  hash: string;
  at: number;
}

interface PendingCreate {
  path: string;
  hash: string;
  at: number;
}

interface PathPair {
  oldPath: string;
  newPath: string;
}

function splitPath(p: string): string[] {
  return p.split(/[\\/]/);
}

function sameSegments(a: string[], b: string[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (segment, index) => segment.toLowerCase() === b[index].toLowerCase(),
    )
  );
}

function commonPrefix(paths: string[][]): string[] {
  const first = paths[0];
  let length = Math.min(...paths.map((segments) => segments.length));
  for (let index = 0; index < length; index++) {
    if (
      paths.some((segments) => !sameSegments([segments[index]], [first[index]]))
    ) {
      length = index;
      break;
    }
  }
  return first.slice(0, length);
}

function joinPrefix(segments: string[], samplePath: string): string {
  return segments.join(samplePath.includes("\\") ? "\\" : "/");
}

/**
 * Pairs of files under a shared old/new folder prefix fold into one folder
 * move. Requires at least two pairs, a prefix below root/drive, a real
 * location change, and identical relative paths on both sides; anything else
 * stays individual file moves so mixed batches are never misread.
 */
function foldFolderMove(pairs: PathPair[]): PathPair | null {
  if (pairs.length < 2) return null;
  const oldSegments = pairs.map((pair) => splitPath(pair.oldPath));
  const newSegments = pairs.map((pair) => splitPath(pair.newPath));
  const oldPrefix = commonPrefix(oldSegments);
  const newPrefix = commonPrefix(newSegments);
  if (oldPrefix.length === 0 || newPrefix.length === 0) return null;
  if (sameSegments(oldPrefix, newPrefix)) return null;
  const meaningful = oldPrefix.filter(
    (segment) => segment !== "" && !/^[A-Za-z]:$/.test(segment),
  );
  if (meaningful.length === 0) return null;
  for (let index = 0; index < pairs.length; index++) {
    const oldRel = oldSegments[index].slice(oldPrefix.length);
    const newRel = newSegments[index].slice(newPrefix.length);
    if (oldRel.length === 0 || newRel.length === 0) return null;
    if (!sameSegments(oldRel, newRel)) return null;
  }
  return {
    oldPath: joinPrefix(oldPrefix, pairs[0].oldPath),
    newPath: joinPrefix(newPrefix, pairs[0].newPath),
  };
}

function moveDecisions(pairs: PathPair[]): CorrelatorDecision[] {
  const folder = foldFolderMove(pairs);
  if (folder) {
    return [
      {
        kind: "move",
        oldPath: folder.oldPath,
        newPath: folder.newPath,
        isDirectory: true,
      },
    ];
  }
  return pairs.map((pair) => ({
    kind: "move",
    oldPath: pair.oldPath,
    newPath: pair.newPath,
  }));
}

export class MoveCorrelator {
  private readonly windowMs: number;
  private readonly burstCap: number;
  private readonly now: () => number;
  private deletes: PendingDelete[] = [];
  private creates: PendingCreate[] = [];
  private inBulk = false;
  private bulkUntil = 0;

  constructor(options: MoveCorrelatorOptions = {}) {
    this.windowMs = options.windowMs ?? DEFAULT_CORRELATION_WINDOW_MS;
    this.burstCap = options.burstCap ?? DEFAULT_BURST_CAP;
    this.now = options.now ?? (() => Date.now());
  }

  /** Record one watcher event. Returns immediate decisions (only bulk). */
  record(event: MoveCorrelatorEvent): CorrelatorDecision[] {
    const at = this.now();
    if (this.inBulk) {
      if (at < this.bulkUntil) {
        this.bulkUntil = at + this.windowMs;
        return [];
      }
      this.inBulk = false;
    }

    if (event.kind === "deleted") {
      this.deletes.push({ path: event.path, hash: event.hash, at });
      if (this.deletes.length > this.burstCap) {
        this.deletes = [];
        this.creates = [];
        this.inBulk = true;
        this.bulkUntil = at + this.windowMs;
        return [{ kind: "bulk" }];
      }
    } else {
      this.creates.push({ path: event.path, hash: event.hash, at });
    }
    return [];
  }

  /** Close expired windows and return the decisions they produced. */
  flush(now: number = this.now()): CorrelatorDecision[] {
    if (this.inBulk) {
      if (now < this.bulkUntil) return [];
      this.inBulk = false;
    }

    const decisions: CorrelatorDecision[] = [];
    const pairs = this.takePairs(now);
    decisions.push(...moveDecisions(pairs));

    const remainingDeletes: PendingDelete[] = [];
    for (const deleted of this.deletes) {
      if (deleted.at + this.windowMs <= now) {
        decisions.push({
          kind: "delete",
          path: deleted.path,
          hash: deleted.hash,
        });
      } else {
        remainingDeletes.push(deleted);
      }
    }
    this.deletes = remainingDeletes;

    const remainingCreates: PendingCreate[] = [];
    for (const created of this.creates) {
      if (created.at + this.windowMs <= now) {
        decisions.push({ kind: "create", path: created.path });
      } else {
        remainingCreates.push(created);
      }
    }
    this.creates = remainingCreates;

    return decisions;
  }

  /**
   * Removes uniquely hash-matched delete/create pairs whose window has closed
   * (earliest member + window <= now) and whose events lie within the window
   * of each other. Multi-candidate hashes stay pending and flush unpaired.
   */
  private takePairs(now: number): PathPair[] {
    const deletesByHash = new Map<string, PendingDelete[]>();
    for (const deleted of this.deletes) {
      const list = deletesByHash.get(deleted.hash) ?? [];
      list.push(deleted);
      deletesByHash.set(deleted.hash, list);
    }
    const createsByHash = new Map<string, PendingCreate[]>();
    for (const created of this.creates) {
      const list = createsByHash.get(created.hash) ?? [];
      list.push(created);
      createsByHash.set(created.hash, list);
    }

    const pairs: PathPair[] = [];
    const pairedDeletes = new Set<PendingDelete>();
    const pairedCreates = new Set<PendingCreate>();
    const seenHashes = new Set<string>();
    for (const deleted of this.deletes) {
      if (seenHashes.has(deleted.hash)) continue;
      seenHashes.add(deleted.hash);
      const deletes = deletesByHash.get(deleted.hash) ?? [];
      const creates = createsByHash.get(deleted.hash) ?? [];
      if (deletes.length !== 1 || creates.length !== 1) continue;
      const candidateDelete = deletes[0];
      const candidateCreate = creates[0];
      if (Math.abs(candidateDelete.at - candidateCreate.at) > this.windowMs) {
        continue;
      }
      if (
        Math.min(candidateDelete.at, candidateCreate.at) + this.windowMs >
        now
      ) {
        continue;
      }
      pairedDeletes.add(candidateDelete);
      pairedCreates.add(candidateCreate);
      pairs.push({
        oldPath: candidateDelete.path,
        newPath: candidateCreate.path,
      });
    }

    this.deletes = this.deletes.filter(
      (deleted) => !pairedDeletes.has(deleted),
    );
    this.creates = this.creates.filter(
      (created) => !pairedCreates.has(created),
    );
    return pairs;
  }
}
