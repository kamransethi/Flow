// Replaces services/storage/v2/v2Repository.ts's createV2Repository: one document, held by the host.
import * as original from "@/services/storage/v2/v2Repository?ofk-original";
import { commit, hostState } from "../adapter/host";

export * from "@/services/storage/v2/v2Repository?ofk-original";

const record = () => {
  const state = hostState();
  if (!state) return null;
  return {
    id: state.document.id,
    revision: state.revision,
    schemaVersion: state.document.schemaVersion,
    document: state.document,
    savedAt: state.savedAt,
  };
};

export function createV2Repository(
  _factory: unknown,
): original.V2DocumentRepository {
  return {
    saveDocument: async (
      id,
      document,
      revision,
      expectedRevision = revision - 1,
    ) => {
      const stored = hostState();
      if (stored && stored.revision !== expectedRevision)
        return { status: "stale", storedRevision: stored.revision };
      commit(document, revision);
      return { status: "saved", record: record()! };
    },
    loadDocument: async (id) => {
      const found = record();
      return found && found.id === id
        ? { status: "ok", record: found }
        : { status: "missing" };
    },
    listDocuments: async () => [],
    listArchive: async () => [],
    archiveDocuments: async () => undefined,
    restoreDocuments: async () => undefined,
    deleteDocument: async () => undefined,
    saveThumbnail: async () => undefined,
    listThumbnails: async () => new Map(),
  };
}
