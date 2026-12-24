/**
 * Jest runtime double for ESM-only @ironcalc/workbook.
 *
 * The real React component plus wasm engine are exercised in Playwright. This
 * module makes the renderer registry importable under Jest's CommonJS
 * transform, where the package's import-only export cannot be resolved.
 */

export const IronCalc = () => null;

export class Model {
  static fromBytes = jest.fn(() => new Model());

  flushSendQueue = jest.fn(() => new Uint8Array());
  free = jest.fn();
  toBytes = jest.fn(() => new Uint8Array());
}

export const init = jest.fn(async () => undefined);
