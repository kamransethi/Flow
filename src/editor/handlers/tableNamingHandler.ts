/**
 * AI table naming handler — extension host side.
 *
 * Receives a REQUEST_TABLE_NAMES message from the webview containing raw HTML
 * snippets of nested tables, calls the configured LLM to generate a short
 * descriptive title for each one, and returns TABLE_NAMES_RESULT.
 *
 * Resolution order:
 *   1. LLM call (configured provider via providerFactory)
 *   2. Column-header heuristic (join <th> texts with " / ")
 *   3. null — caller falls back to plain "Table N"
 *
 * All errors are caught silently; the webview always receives a full names
 * array (some entries may be null).
 */

import { load } from "cheerio/slim";
import { MessageType } from "../../shared/messageTypes";
import { type HandlerContext, type MessageRouter } from "../messageRouter";
import { generateOnce } from "../../features/llm/oneShotLlm";
import { getExtensionConfig } from "../../config/extensionConfig";
import { aiAvailability } from "../../shared/aiAvailability";

const NAMING_PROMPT =
  "Give a short 3–6 word descriptive title for this table. Return only the title, no punctuation at the end.";

const MAX_NAME_LENGTH = 60;
const AI_TIMEOUT_MS = 8_000;

// ── LLM call ────────────────────────────────────────────────────────────────

/**
 * Ask the configured LLM for a short table title.
 * Returns null on any failure (timeout, unavailable, unexpected output).
 */
async function llmName(tableHtml: string): Promise<string | null> {
  const response = await generateOnce(
    [
      { role: "system", content: NAMING_PROMPT },
      { role: "user", content: tableHtml },
    ],
    { timeoutMs: AI_TIMEOUT_MS },
  );
  if (!response) return null;

  const name = response
    .trim()
    .replace(/[.!?]+$/, "")
    .trim();
  return name ? name.slice(0, MAX_NAME_LENGTH) : null;
}

// ── Heuristic fallback ───────────────────────────────────────────────────────

/**
 * Extract a name from the table's own <th> header row — mirrors
 * heuristic_name() in table_namer.py.
 *
 * Returns "Col1 / Col2 / Col3" for a header row, or the first non-empty
 * cell text when there are no <th> elements, or null for an empty table.
 */
function heuristicName(tableHtml: string): string | null {
  try {
    const $ = load(tableHtml);
    const table = $("table").first();
    if (table.length === 0) return null;

    const firstRow = table.find("tr").first();
    if (firstRow.length === 0) return null;

    const cells = firstRow.find("td, th");
    if (cells.length === 0) return null;

    const ths = firstRow.find("th");
    const isHeaderRow = ths.length === cells.length;

    const texts: string[] = [];
    cells.each((_, el) => {
      const text = $(el).text().replace(/\s+/g, " ").trim();
      if (text) {
        texts.push(text);
      }
    });

    if (texts.length === 0) return null;

    const name = isHeaderRow ? texts.join(" / ") : texts[0];
    return name.slice(0, MAX_NAME_LENGTH) || null;
  } catch {
    return null;
  }
}

// ── Handler ──────────────────────────────────────────────────────────────────

async function handleRequestTableNames(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  const snippets = message.tableHtmlSnippets as string[] | undefined;
  if (!Array.isArray(snippets) || snippets.length === 0) {
    ctx.webview.postMessage({
      type: MessageType.TABLE_NAMES_RESULT,
      names: [],
    });
    return;
  }

  const cfg = getExtensionConfig();
  // TABLE_NAMES_RESULT has no error field: while text AI is off the LLM step
  // is skipped and names come from the heuristic (ADR 0016).
  const useAi = cfg.pasteAiNameExtractedTables && aiAvailability(cfg).text;

  const names: Array<string | null> = await Promise.all(
    snippets.map(async (html) => {
      if (useAi) {
        const ai = await llmName(html);
        if (ai) return ai;
      }
      // Always try the heuristic as the next fallback
      return heuristicName(html);
    }),
  );

  ctx.webview.postMessage({ type: MessageType.TABLE_NAMES_RESULT, names });
}

export function registerTableNamingHandler(router: MessageRouter): void {
  router.register(MessageType.REQUEST_TABLE_NAMES, handleRequestTableNames);
}

// HostPlugin manifest
import type { HostPlugin } from "../hostPlugin";
export const plugin: HostPlugin = {
  register(router) {
    registerTableNamingHandler(router);
  },
};
