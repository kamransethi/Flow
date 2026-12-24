/**
 * `workspace.fs.readFile` returns a Node `Buffer` in the extension host, and
 * `Buffer` has a `toJSON()` that turns it into `{type:"Buffer",data:[...]}`
 * on the way to the webview. A plain `Uint8Array` is sent as binary instead.
 * Pooled buffers (small files) share a larger ArrayBuffer, so copy those.
 */
export function toPlainBytes(b: Uint8Array): Uint8Array {
  const exact = b.byteOffset === 0 && b.byteLength === b.buffer.byteLength;
  return exact ? new Uint8Array(b.buffer, 0, b.byteLength) : new Uint8Array(b);
}
