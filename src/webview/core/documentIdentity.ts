/**
 * Per-document identity for the Flow shell header (name + workspace/folder
 * subtitle). The host sends both on UPDATE; tests and older hosts fall back to
 * the document path when only the name is missing.
 */

export interface DocumentIdentity {
  name: string;
  subtitle: string;
}

let identity: DocumentIdentity = { name: "", subtitle: "" };

export function setDocumentIdentity(next: {
  documentName?: unknown;
  documentSubtitle?: unknown;
}): void {
  identity = {
    name:
      typeof next.documentName === "string"
        ? next.documentName.trim()
        : identity.name,
    subtitle:
      typeof next.documentSubtitle === "string"
        ? next.documentSubtitle.trim()
        : identity.subtitle,
  };
}

export function getDocumentIdentity(): DocumentIdentity {
  return { ...identity };
}

export function documentNameFromPath(fsPath: string | undefined): string {
  const leaf = (fsPath ?? "").split(/[\\/]/).filter(Boolean).pop();
  return leaf || "Untitled";
}

export function resolveDocumentIdentity(
  current: DocumentIdentity,
  fsPath: string | undefined,
): DocumentIdentity {
  return {
    name: current.name || documentNameFromPath(fsPath),
    subtitle: current.subtitle,
  };
}
