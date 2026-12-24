/**
 * .xlsx <-> IronCalc "ic bytes" bridge for the extension host.
 *
 * Wraps @ironcalc/wasm-xlsx, the WebAssembly build of IronCalc that includes
 * the xlsx reader and writer (the plain @ironcalc/wasm used by the webview
 * has the engine only). It is one platform-independent .wasm file, so a
 * single VSIX works on macOS, Windows and Linux. The earlier native addon
 * (@ironcalc/nodejs) shipped one compiled binary per OS, which left every
 * platform but the build machine's without .xlsx support.
 *
 * There is deliberately no field-by-field workbook bridge here. Every build
 * of the engine speaks IronCalc's own internal binary format, so this module
 * only converts:
 *
 *     .xlsx file  --Model.fromXlsx().toBytes()-->  ic bytes  --> webview
 *     webview --> ic bytes  --Model.fromBytes().toXlsx()-->  .xlsx file
 *
 * Everything IronCalc models (cell styles, column widths, merged cells,
 * frozen panes, number formats, multiple sheets) survives that round trip,
 * because IronCalc itself does the serializing. What its xlsx reader/writer
 * does not model, notably charts, images and pivot tables, is still dropped;
 * that is an upstream limit, not this module's.
 *
 * Loading is lazy and wrapped in try/catch, NOT a top-level import: this
 * module is reachable from extension.ts's static import chain (via
 * spreadsheetHandler.ts), so a failure to instantiate the wasm must make
 * .xlsx unavailable, not crash activation of the whole extension.
 */

import * as fs from "fs";
import * as path from "path";
import type { Model } from "@ironcalc/wasm-xlsx";

/** Thrown when the IronCalc xlsx engine (wasm) cannot be loaded. */
export class XlsxEngineUnavailableError extends Error {
  constructor(cause: unknown) {
    super(
      "The Excel engine could not be loaded. " +
        ".xlsx editing is unavailable here (.csv still works normally).",
    );
    this.name = "XlsxEngineUnavailableError";
    this.cause = cause;
  }
}

type IronCalcModelCtor = {
  new (
    name: string,
    locale: string,
    timezone: string,
    languageId: string,
  ): Model;
  fromXlsx(
    bytes: Uint8Array,
    name: string,
    locale: string,
    timezone: string,
    languageId: string,
  ): Model;
  fromBytes(bytes: Uint8Array, languageId: string): Model;
};

type IronCalcWasmXlsx = {
  Model: IronCalcModelCtor;
  initSync(input: { module: Uint8Array }): unknown;
};

const WASM_FILE = "ironcalc_xlsx_bg.wasm";

/**
 * In the packaged extension `scripts/build-extension.js` copies the wasm next
 * to `dist/extension.js` (same pattern as resvg.wasm). Unbundled (tests, dev)
 * it is read from the package itself.
 */
function locateWasm(): string {
  const distCandidate = path.join(__dirname, WASM_FILE);
  if (fs.existsSync(distCandidate)) return distCandidate;
  try {
    return require.resolve("@ironcalc/wasm-xlsx/wasm_bg.wasm");
  } catch {
    return distCandidate;
  }
}

let cachedEngine: IronCalcWasmXlsx | null = null;
let cachedLoadError: unknown = null;

/** Lazily loads and instantiates the engine, caching success or failure so we only pay the cost (and only surface one error) once per session. */
function getEngine(): IronCalcWasmXlsx {
  if (cachedEngine) return cachedEngine;
  if (cachedLoadError) throw new XlsxEngineUnavailableError(cachedLoadError);
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- must stay a lazy require, see module doc comment above.
    const engine = require("@ironcalc/wasm-xlsx") as IronCalcWasmXlsx;
    engine.initSync({ module: fs.readFileSync(locateWasm()) });
    cachedEngine = engine;
    return engine;
  } catch (err) {
    cachedLoadError = err;
    throw new XlsxEngineUnavailableError(err);
  }
}

// "en" locale's own FmtSettings already default currency to USD
// ("$"#,##0.00) — "en-US" is not a supported IronCalc locale.
const LOCALE = "en";
const TIMEZONE = "UTC";
const LANGUAGE = "en";

/** True for paths this module can load/save (i.e. real Excel workbooks). */
export function isTsvPath(filePath: string): boolean {
  return filePath.toLowerCase().endsWith(".tsv");
}

export function isXlsxPath(filePath: string): boolean {
  return /\.xlsx$/i.test(filePath);
}

/**
 * Writes `model` out as `filePath`, replacing any existing file. Writes to a
 * temp name in the same directory and renames over the target, so a crash
 * mid-write never leaves a half-written .xlsx on disk.
 */
function saveModelToXlsx(model: Model, filePath: string): void {
  const tmpPath = `${filePath}.${process.pid}-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2)}.tmp`;
  fs.writeFileSync(tmpPath, model.toXlsx());
  fs.renameSync(tmpPath, filePath);
}

/**
 * Creates a new, empty single-sheet .xlsx file. Used when a spreadsheet
 * block's sidecar is created: the generic linked-file pipeline writes utf8
 * text, which would produce a corrupt "xlsx" file.
 */
export function createEmptyXlsx(filePath: string, sheetName = "Sheet1"): void {
  const { Model } = getEngine();
  const model = new Model("Spreadsheet", LOCALE, TIMEZONE, LANGUAGE);
  model.renameSheet(0, sheetName);
  model.evaluate();
  saveModelToXlsx(model, filePath);
}

/**
 * Reads an .xlsx file and returns it as base64 IronCalc ic bytes, ready to
 * hand to the webview (which hydrates it with @ironcalc/wasm's
 * `Model.fromBytes`).
 */
export function readXlsxAsIcBase64(filePath: string): string {
  const { Model } = getEngine();
  const model = Model.fromXlsx(
    new Uint8Array(fs.readFileSync(filePath)),
    path.basename(filePath, path.extname(filePath)),
    LOCALE,
    TIMEZONE,
    LANGUAGE,
  );
  model.evaluate();
  return Buffer.from(model.toBytes()).toString("base64");
}

/**
 * Writes base64 ic bytes (as produced by the webview's `Model.toBytes()`)
 * back out as an .xlsx file.
 */
export function writeIcBase64AsXlsx(filePath: string, base64: string): void {
  const { Model } = getEngine();
  const model = Model.fromBytes(
    new Uint8Array(Buffer.from(base64, "base64")),
    LANGUAGE,
  );
  model.evaluate();
  saveModelToXlsx(model, filePath);
}
