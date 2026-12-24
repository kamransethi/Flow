/**
 * pdf.js's component viewer (`pdf_viewer.mjs`) reads `globalThis.pdfjsLib` when
 * it is evaluated. ES imports run in source order, so importing this module
 * first guarantees the global exists before the viewer module loads.
 */
import * as pdfjsLib from "pdfjs-dist";

(globalThis as unknown as { pdfjsLib: typeof pdfjsLib }).pdfjsLib = pdfjsLib;

export { pdfjsLib };
