import { MessageType } from "../../shared/messageTypes";
import { emitExtensionEvent } from "./extensionEventBus";

export type ExternalResourceState =
  "deferred" | "loading" | "ready" | "missing" | "error";

export interface ExternalResourceSnapshot {
  state: ExternalResourceState;
  content?: string;
  revision?: string;
  message?: string;
}

type ResourceListener = (snapshot: ExternalResourceSnapshot) => void;

interface ResourceEntry {
  snapshot: ExternalResourceSnapshot;
  requestId?: string;
  listeners: Set<ResourceListener>;
}

const resources = new Map<string, ResourceEntry>();
const observedPaths = new Map<Element, string>();
let observer: IntersectionObserver | null = null;
let requestSequence = 0;
let listening = false;

function getEntry(filePath: string): ResourceEntry {
  let entry = resources.get(filePath);
  if (!entry) {
    entry = {
      snapshot: { state: "deferred" },
      listeners: new Set(),
    };
    resources.set(filePath, entry);
  }
  return entry;
}

function publish(filePath: string, snapshot: ExternalResourceSnapshot): void {
  const entry = getEntry(filePath);
  entry.snapshot = snapshot;
  for (const listener of entry.listeners) listener(snapshot);
}

function handleHostMessage(event: MessageEvent): void {
  const message = event.data as Record<string, unknown> | undefined;
  if (!message?.type || typeof message.filePath !== "string") return;

  if (message.type === MessageType.LINKED_FILE_READ) {
    const entry = resources.get(message.filePath);
    if (
      !entry ||
      typeof message.requestId !== "string" ||
      message.requestId !== entry.requestId
    ) {
      return;
    }
    entry.requestId = undefined;
    publish(message.filePath, {
      state: "ready",
      content: typeof message.content === "string" ? message.content : "",
      revision:
        typeof message.revision === "string" ? message.revision : undefined,
    });
    return;
  }

  if (message.type === MessageType.LINKED_FILE_CHANGED) {
    if (message.exists === false) {
      publish(message.filePath, { state: "missing" });
      return;
    }
    if (typeof message.content !== "string") {
      publish(message.filePath, {
        state: "error",
        message: "The linked file exists but could not be read.",
      });
      return;
    }
    publish(message.filePath, {
      state: "ready",
      content: message.content,
      revision:
        typeof message.revision === "string" ? message.revision : undefined,
    });
  }
}

function ensureMessageListener(): void {
  if (listening) return;
  window.addEventListener("message", handleHostMessage);
  listening = true;
}

export function subscribeExternalResource(
  filePath: string,
  listener: ResourceListener,
): () => void {
  ensureMessageListener();
  const entry = getEntry(filePath);
  entry.listeners.add(listener);
  listener(entry.snapshot);
  return () => {
    entry.listeners.delete(listener);
  };
}

export function loadExternalResource(
  filePath: string,
  options: { force?: boolean } = {},
): void {
  ensureMessageListener();
  const entry = getEntry(filePath);
  if (
    entry.snapshot.state === "loading" ||
    (!options.force && entry.snapshot.state === "ready")
  ) {
    return;
  }
  const requestId = `linked-read-${++requestSequence}`;
  entry.requestId = requestId;
  publish(filePath, { state: "loading" });
  emitExtensionEvent("linkedContent:readFile", { filePath, requestId });
}

export function reloadExternalResource(filePath: string): void {
  loadExternalResource(filePath, { force: true });
}

function getObserver(): IntersectionObserver | null {
  if (observer) return observer;
  if (typeof window.IntersectionObserver !== "function") return null;
  observer = new window.IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const filePath = observedPaths.get(entry.target);
        if (!filePath) continue;
        observer?.unobserve(entry.target);
        observedPaths.delete(entry.target);
        loadExternalResource(filePath);
      }
    },
    { rootMargin: "320px 0px" },
  );
  return observer;
}

export function observeExternalResource(
  element: Element,
  filePath: string,
  listener: ResourceListener,
): () => void {
  const unsubscribe = subscribeExternalResource(filePath, listener);
  const sharedObserver = getObserver();
  if (sharedObserver) {
    observedPaths.set(element, filePath);
    sharedObserver.observe(element);
  } else {
    loadExternalResource(filePath);
  }
  return () => {
    unsubscribe();
    observedPaths.delete(element);
    sharedObserver?.unobserve(element);
  };
}

export function getExternalResourceSnapshot(
  filePath: string,
): ExternalResourceSnapshot {
  return getEntry(filePath).snapshot;
}

export function resetExternalResourceBrokerForTests(): void {
  if (listening) {
    window.removeEventListener("message", handleHostMessage);
    listening = false;
  }
  observer?.disconnect();
  observer = null;
  observedPaths.clear();
  resources.clear();
  requestSequence = 0;
}
