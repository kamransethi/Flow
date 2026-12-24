/**
 * Stand-in for `dompurify` inside the Mermaid parser bundle only
 * (scripts/build-side-bundles.js aliases it; ADR 0020). Without a DOM, the real
 * DOMPurify exports an object with no `addHook`, and Mermaid's text
 * sanitising throws while parsing gantt and similar charts. Parsing never
 * renders, so nothing needs sanitising.
 */
const DOMPurifyStub = {
  isSupported: false,
  addHook(): void {},
  removeHook(): void {},
  removeHooks(): void {},
  removeAllHooks(): void {},
  setConfig(): void {},
  clearConfig(): void {},
  sanitize(dirty: unknown): string {
    return String(dirty);
  },
};

export default DOMPurifyStub;
