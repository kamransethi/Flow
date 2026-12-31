/**
 * homePipelineModel.ts — pure status pipeline and Docs mini-sheet model for
 * the Flow Home stewardship cockpit (spec 267). Fixed `status` property, no
 * settings; known statuses get semantic tones and unknown values hash into
 * the same token tone palette.
 */

import {
  HOME_STATUS_PROPERTY,
  type HomeDocRow,
  type HomePipelineModel,
  type HomePipelineStatus,
} from "../../shared/payloads/homePayloads";
import { SHEET_STATUS_OPTIONS } from "../../shared/sheetModel";
import { statusTone } from "../../shared/statusPipeline";
import { toNoteRef, type ActionRegistry } from "./homeRows";

export interface HomeDocInput {
  path: string;
  title: string;
  status: string | null;
  owner: string | null;
  mtimeMs: number;
  hasFrontmatter: boolean;
}

function statusRank(value: string): number {
  const wanted = value.toLowerCase();
  const index = SHEET_STATUS_OPTIONS.findIndex(
    (option) => option.toLowerCase() === wanted,
  );
  return index === -1 ? SHEET_STATUS_OPTIONS.length : index;
}

export function buildPipelineModel(
  input: {
    workspacePath: string;
    docs: readonly HomeDocInput[];
    openSheetActionId: string;
  },
  registry: ActionRegistry,
): HomePipelineModel {
  const docs: HomeDocRow[] = [...input.docs]
    .sort(
      (a, b) => a.title.localeCompare(b.title) || a.path.localeCompare(b.path),
    )
    .map((doc) => ({
      path: doc.path,
      title: doc.title,
      status: doc.status,
      owner: doc.owner,
      mtimeMs: doc.mtimeMs,
      hasFrontmatter: doc.hasFrontmatter,
      openActionId: toNoteRef(registry, {
        workspacePath: input.workspacePath,
        path: doc.path,
        title: doc.title,
      }).actionId,
    }));

  const counts = new Map<string, { value: string; count: number }>();
  let missingCount = 0;
  let anyFrontmatter = false;
  for (const doc of docs) {
    if (doc.hasFrontmatter) anyFrontmatter = true;
    const status = doc.status?.trim();
    if (!status) {
      missingCount++;
      continue;
    }
    const key = status.toLowerCase();
    const prev = counts.get(key);
    if (prev) prev.count++;
    else counts.set(key, { value: status, count: 1 });
  }
  const statuses: HomePipelineStatus[] = [...counts.values()]
    .sort(
      (a, b) =>
        statusRank(a.value) - statusRank(b.value) ||
        a.value.localeCompare(b.value),
    )
    .map((entry) => ({
      value: entry.value,
      count: entry.count,
      tone: statusTone(entry.value),
    }));

  const options: string[] = [...SHEET_STATUS_OPTIONS];
  for (const status of statuses) {
    if (!options.some((o) => o.toLowerCase() === status.value.toLowerCase())) {
      options.push(status.value);
    }
  }

  const pipeline: HomePipelineModel = {
    workspacePath: input.workspacePath,
    property: HOME_STATUS_PROPERTY,
    statuses,
    missingCount,
    totalDocs: docs.length,
    docs,
    statusOptions: options,
    openSheetActionId: input.openSheetActionId,
  };
  if (docs.length === 0) pipeline.emptyKind = "noDocs";
  else if (statuses.length === 0) {
    pipeline.emptyKind = anyFrontmatter ? "noStatus" : "noFrontmatter";
  }
  return pipeline;
}
