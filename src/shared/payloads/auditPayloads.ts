/** Host replies to the Issues tab's local-file checks (webview `auditSection.ts`). */
export type AuditCheckFileResultPayload = {
  requestId: string;
  exists: boolean;
  suggestions?: string[];
};

/** `path` is document-relative; null when the user cancelled the dialog. */
export type AuditPickFileResultPayload = {
  requestId: string;
  path: string | null;
};
