import { MessageType } from "../../shared/messageTypes";
import { emitExtensionEvent } from "./extensionEventBus";

export type ExternalDraftState =
  "clean" | "dirty" | "saving" | "error" | "conflict";

export type ExternalDraftPayload =
  { kind: "text"; content: string } | { kind: "binary"; base64: string };

export interface ExternalDraft {
  id: string;
  filePath: string;
  payload: ExternalDraftPayload;
  revision?: string;
  state: ExternalDraftState;
  message?: string;
}

export interface StageExternalDraftInput {
  filePath: string;
  payload: ExternalDraftPayload;
  revision?: string;
}

export interface ExternalSaveResult {
  status: "ok" | "conflict" | "error";
}

export interface ExternalSaveSummary {
  saved: string[];
  failed: string[];
}

type DraftListener = (draft: ExternalDraft) => void;
type RegistryListener = () => void;

const drafts = new Map<string, ExternalDraft>();
const draftListeners = new Map<string, Set<DraftListener>>();
const registryListeners = new Set<RegistryListener>();
const pendingWrites = new Map<
  string,
  {
    draftId: string;
    resolve: (result: ExternalSaveResult) => void;
  }
>();
const pendingFlushes = new Map<string, () => void | Promise<void>>();

let requestSequence = 0;
let listening = false;

function notifyDraft(id: string): void {
  const draft = drafts.get(id);
  if (!draft) return;
  for (const listener of draftListeners.get(id) ?? []) listener({ ...draft });
  notifyRegistry();
}

function notifyRegistry(): void {
  for (const listener of registryListeners) listener();
  emitExtensionEvent("documentDirtyChange", {
    externalDirty: hasDirtyExternalDrafts(),
  });
}

function samePayload(
  left: ExternalDraftPayload,
  right: ExternalDraftPayload,
): boolean {
  if (left.kind !== right.kind) return false;
  return left.kind === "text"
    ? left.content === (right as { kind: "text"; content: string }).content
    : left.base64 === (right as { kind: "binary"; base64: string }).base64;
}

function markDivergentDrafts(filePath: string): void {
  const matching = [...drafts.values()].filter(
    (draft) => draft.filePath === filePath && draft.state !== "clean",
  );
  if (matching.length < 2) return;
  const [first, ...rest] = matching;
  if (rest.every((draft) => samePayload(first.payload, draft.payload))) return;
  for (const draft of matching) {
    draft.state = "conflict";
    draft.message = "Two containers have different edits for this file.";
    notifyDraft(draft.id);
  }
}

function handleWriteResult(event: MessageEvent): void {
  const message = event.data as Record<string, unknown> | undefined;
  if (
    message?.type !== MessageType.LINKED_FILE_WRITE_RESULT ||
    typeof message.requestId !== "string"
  ) {
    return;
  }
  const pending = pendingWrites.get(message.requestId);
  if (!pending) return;
  pendingWrites.delete(message.requestId);
  const draft = drafts.get(pending.draftId);
  const status =
    message.status === "ok" ||
    message.status === "conflict" ||
    message.status === "error"
      ? message.status
      : "error";
  if (draft) {
    draft.state = status === "ok" ? "clean" : status;
    draft.message =
      typeof message.message === "string" ? message.message : undefined;
    if (status === "ok" && typeof message.revision === "string") {
      draft.revision = message.revision;
    }
    notifyDraft(draft.id);
  }
  pending.resolve({ status });
}

function ensureMessageListener(): void {
  if (listening) return;
  window.addEventListener("message", handleWriteResult);
  listening = true;
}

export function stageExternalDraft(
  id: string,
  input: StageExternalDraftInput,
): void {
  ensureMessageListener();
  drafts.set(id, {
    id,
    filePath: input.filePath,
    payload: input.payload,
    revision: input.revision,
    state: "dirty",
  });
  notifyDraft(id);
  markDivergentDrafts(input.filePath);
}

export function updateExternalDraftRevision(
  id: string,
  revision: string | undefined,
): void {
  const draft = drafts.get(id);
  if (!draft) return;
  draft.revision = revision;
}

export function markExternalDraftConflict(
  id: string,
  _revision: string | undefined,
  message = "The external file changed on disk.",
): void {
  const draft = drafts.get(id);
  if (!draft || draft.state === "clean") return;
  draft.state = "conflict";
  draft.message = message;
  notifyDraft(id);
}

export function subscribeExternalDraft(
  id: string,
  listener: DraftListener,
): () => void {
  let listeners = draftListeners.get(id);
  if (!listeners) {
    listeners = new Set();
    draftListeners.set(id, listeners);
  }
  listeners.add(listener);
  const draft = drafts.get(id);
  if (draft) listener({ ...draft });
  return () => listeners?.delete(listener);
}

export function subscribeExternalDraftRegistry(
  listener: RegistryListener,
): () => void {
  registryListeners.add(listener);
  return () => registryListeners.delete(listener);
}

export function getExternalDraft(id: string): ExternalDraft | undefined {
  const draft = drafts.get(id);
  return draft ? { ...draft } : undefined;
}

export function unregisterExternalDraft(id: string): void {
  drafts.delete(id);
  draftListeners.delete(id);
  notifyRegistry();
}

export function discardExternalDraft(id: string): void {
  unregisterExternalDraft(id);
}

export function hasDirtyExternalDrafts(): boolean {
  return [...drafts.values()].some((draft) => draft.state !== "clean");
}

export function saveExternalDraft(
  id: string,
  options: { overwrite?: boolean } = {},
): Promise<ExternalSaveResult> {
  ensureMessageListener();
  const draft = drafts.get(id);
  if (!draft) return Promise.resolve({ status: "ok" });
  if (draft.state === "clean") return Promise.resolve({ status: "ok" });
  if (draft.state === "conflict" && !options.overwrite) {
    return Promise.resolve({ status: "conflict" });
  }
  if (draft.state === "saving") {
    const active = [...pendingWrites.entries()].find(
      ([, pending]) => pending.draftId === id,
    );
    if (active) {
      return new Promise((resolve) => {
        const originalResolve = active[1].resolve;
        active[1].resolve = (result) => {
          originalResolve(result);
          resolve(result);
        };
      });
    }
  }

  const requestId = `linked-write-${++requestSequence}`;
  draft.state = "saving";
  draft.message = undefined;
  notifyDraft(id);

  const result = new Promise<ExternalSaveResult>((resolve) => {
    pendingWrites.set(requestId, { draftId: id, resolve });
  });
  const common = {
    filePath: draft.filePath,
    requestId,
    expectedRevision: draft.revision,
    overwrite: options.overwrite,
  };
  if (draft.payload.kind === "binary") {
    emitExtensionEvent("linkedContent:writeXlsx", {
      ...common,
      icBase64: draft.payload.base64,
    });
  } else {
    emitExtensionEvent("linkedContent:writeFile", {
      ...common,
      content: draft.payload.content,
    });
  }
  return result;
}

export async function saveAllExternalDrafts(): Promise<ExternalSaveSummary> {
  const candidates = [...drafts.values()].filter(
    (draft) => draft.state !== "clean",
  );
  const byFilePath = new Map<string, ExternalDraft[]>();
  for (const draft of candidates) {
    const group = byFilePath.get(draft.filePath) ?? [];
    group.push(draft);
    byFilePath.set(draft.filePath, group);
  }
  const results = await Promise.all(
    [...byFilePath.entries()].map(async ([filePath, group]) => {
      const [first, ...duplicates] = group;
      const divergent = duplicates.some(
        (draft) => !samePayload(first.payload, draft.payload),
      );
      if (divergent) {
        markDivergentDrafts(filePath);
        return { filePath, result: { status: "conflict" as const } };
      }
      const result = await saveExternalDraft(first.id);
      if (result.status === "ok") {
        const savedDraft = drafts.get(first.id);
        for (const duplicate of duplicates) {
          duplicate.state = "clean";
          duplicate.revision = savedDraft?.revision;
          duplicate.message = undefined;
          notifyDraft(duplicate.id);
        }
      }
      return { filePath, result };
    }),
  );
  return {
    saved: results
      .filter(({ result }) => result.status === "ok")
      .map(({ filePath }) => filePath),
    failed: results
      .filter(({ result }) => result.status !== "ok")
      .map(({ filePath }) => filePath),
  };
}

export function registerPendingFlush(
  id: string,
  flush: () => void | Promise<void>,
): void {
  pendingFlushes.set(id, flush);
}

export function unregisterPendingFlush(id: string): void {
  pendingFlushes.delete(id);
}

export function hasPendingFlushes(): boolean {
  return pendingFlushes.size > 0;
}

export async function flushAllPending(): Promise<void> {
  const flushes = [...pendingFlushes.values()];
  await Promise.all(flushes.map((flush) => flush()));
}

export function resetExternalDraftsForTests(): void {
  if (listening) {
    window.removeEventListener("message", handleWriteResult);
    listening = false;
  }
  drafts.clear();
  draftListeners.clear();
  registryListeners.clear();
  pendingWrites.clear();
  pendingFlushes.clear();
  requestSequence = 0;
}
