// Imported first by the entry. Cuts every route off the canvas origin (the CSP is the second wall) and removes
// menu rows the build cannot alias away.
import { isLocalUrl } from "./networkGuard";

const base = (): string => window.location.href;
const blocked = (url: string): Error =>
  new Error(`Blocked by the airgapped canvas: ${url.slice(0, 80)}`);

const nativeFetch = window.fetch.bind(window);
window.fetch = (input, init) => {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
  return isLocalUrl(url, base())
    ? nativeFetch(input, init)
    : Promise.reject(blocked(url));
};

const nativeOpen = XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.open = function patchedOpen(
  this: XMLHttpRequest,
  method: string,
  url: string | URL,
  ...rest: unknown[]
): void {
  if (!isLocalUrl(String(url), base())) throw blocked(String(url));
  (nativeOpen as (...args: unknown[]) => void).call(this, method, url, ...rest);
};

navigator.sendBeacon = () => false;

const srcDescriptor = Object.getOwnPropertyDescriptor(
  HTMLImageElement.prototype,
  "src",
);
if (srcDescriptor?.set && srcDescriptor.get) {
  const { get, set } = srcDescriptor;
  Object.defineProperty(HTMLImageElement.prototype, "src", {
    configurable: true,
    enumerable: true,
    get,
    set(this: HTMLImageElement, value: string) {
      set.call(this, isLocalUrl(String(value), base()) ? value : "");
    },
  });
}

// Menu rows the upstream app draws without a stable selector: Home and feedback have no place in a file editor.
const UNWANTED_ROWS =
  /^(home|send feedback|feedback|docs|documentation|share usage stats)\b/i;
new MutationObserver(() => {
  document.querySelectorAll<HTMLElement>('[role="menuitem"]').forEach((row) => {
    if (UNWANTED_ROWS.test((row.textContent ?? "").trim())) row.remove();
  });
}).observe(document.documentElement, { childList: true, subtree: true });
