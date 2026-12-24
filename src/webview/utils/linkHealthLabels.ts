/**
 * linkHealthLabels — the one wording for why a link is broken, shared by the
 * Issues tab's Broken links rows and the marks in the text (spec 155).
 */

import type { BrokenLinkEntry } from "../../shared/payloads/linkHealthPayloads";

export type BrokenLinkReason = NonNullable<BrokenLinkEntry["reason"]>;

export const REASON_LABELS: Record<BrokenLinkReason, string> = {
  "missing-file": "File not found",
  "missing-heading": "Heading not found",
  "legacy-slug": "Old heading anchor",
  "unresolved-wikilink": "No such note",
};
