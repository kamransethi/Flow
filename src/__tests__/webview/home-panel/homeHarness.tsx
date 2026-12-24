/** Shared jsdom harness for the Flow Home tab tests. */

import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

export type Posted = { type: string; [key: string]: unknown };

export interface Harness {
  posted: Posted[];
  render: (el: ReactElement) => void;
  container: HTMLDivElement;
  /** Click the button whose accessible name or text matches. */
  click: (name: string | RegExp) => void;
  button: (name: string | RegExp) => HTMLButtonElement | undefined;
  text: () => string;
  unmount: () => void;
}

export function mount(): Harness {
  const posted: Posted[] = [];
  (window as unknown as { vscode: unknown }).vscode = {
    postMessage: (m: Posted) => posted.push(m),
  };
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  const matches = (b: HTMLButtonElement, name: string | RegExp): boolean => {
    const label = b.getAttribute("aria-label") ?? "";
    const text = b.textContent ?? "";
    return [label, text].some((t) =>
      typeof name === "string" ? t === name : name.test(t),
    );
  };
  const button = (name: string | RegExp) =>
    Array.from(container.querySelectorAll("button")).find((b) =>
      matches(b, name),
    );
  return {
    posted,
    container,
    render: (el) => act(() => root.render(el)),
    button,
    click: (name) => {
      const b = button(name);
      if (!b) throw new Error(`No button ${String(name)}`);
      act(() => b.click());
    },
    text: () => container.textContent ?? "",
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}
