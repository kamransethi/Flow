/**
 * Start the document audit from outside the Issues tab (the host's
 * `OPEN_PROPERTIES_TAB` with `runAudit`, a future command).
 *
 * The audit section (`features/auditSection.ts`) registers its starter while
 * it is mounted; `core/` cannot import features, and features cannot import
 * each other. A start requested before the section exists waits for it.
 */

type AuditStarter = () => void;

let starter: AuditStarter | null = null;
let pending = false;

/** Called by the mounted audit section. Returns the unregister function. */
export function registerAuditStarter(next: AuditStarter): () => void {
  starter = next;
  if (pending) {
    pending = false;
    next();
  }
  return () => {
    if (starter === next) starter = null;
  };
}

/**
 * Run the document audit now, or as soon as the audit section mounts. The
 * section skips the request when a check of the same document is running.
 */
export function startDocumentAudit(): void {
  if (starter) starter();
  else pending = true;
}

/** Test-only: forget the starter and any waiting request. */
export function resetAuditTriggerForTest(): void {
  starter = null;
  pending = false;
}
