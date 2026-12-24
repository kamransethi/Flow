/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * brokenLinksPanel — the broken-link counts for the status bar. The
 * "Show all broken links" command (`flow.fixBrokenLinks`)
 * now focuses the Link health view; see linkHealthView.ts (spec 125).
 */

import type { GraphDatabase } from "../../../core/graph/database";

/**
 * Broken and ambiguous link counts for the status bar — from the shared
 * definition (linkHealth.ts) that graph.json and the AI tools use too, so
 * the numbers agree. Includes broken wikilinks and missing headings, which
 * the status bar used to ignore.
 */
export function computeLinkHealthCounts(db: GraphDatabase): {
  broken: number;
  ambiguous: number;
} {
  const health = db.getLinkHealth();
  // Legacy-slug anchors resolve, so they stay out of the count as they do
  // out of graph.json.
  const broken = health.broken.filter((b) => b.reason !== "legacy-slug");
  return { broken: broken.length, ambiguous: health.ambiguous.length };
}
