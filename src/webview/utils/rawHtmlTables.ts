/**
 * Whether a raw `<table>` block in markdown is kept verbatim.
 *
 * Opening a file keeps it verbatim (extensions/htmlPreservation.ts), so
 * attributes, colspan and header-less tables survive a save. Paste turns
 * web/Excel HTML into markdown first and expects an editable table back, so
 * the paste path parses inside withEditableHtmlTables().
 */

let keepRawHtmlTables = true;

export function rawHtmlTablesKept(): boolean {
  return keepRawHtmlTables;
}

/** Run `fn` with raw HTML tables parsed as editable tables (the paste path). */
export function withEditableHtmlTables<T>(fn: () => T): T {
  const previous = keepRawHtmlTables;
  keepRawHtmlTables = false;
  try {
    return fn();
  } finally {
    keepRawHtmlTables = previous;
  }
}
