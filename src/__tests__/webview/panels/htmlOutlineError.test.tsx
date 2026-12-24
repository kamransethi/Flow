/** @jest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MessageType } from "../../../shared/messageTypes";
import { HtmlOutlineApp } from "../../../webview/html-outline-panel/HtmlOutlineApp";

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const posted: Array<Record<string, unknown>> = [];
let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  posted.length = 0;
  (window as unknown as { vscode: unknown }).vscode = {
    postMessage: (m: Record<string, unknown>) => posted.push(m),
  };
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  delete (window as unknown as { vscode?: unknown }).vscode;
});

it("shows an error state with Retry when the host cannot read the page", async () => {
  await act(async () => {
    root.render(<HtmlOutlineApp title="talk.html" />);
  });
  await act(async () => {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.HTML_OUTLINE_ERROR,
          message: "The file could not be parsed",
        },
      }),
    );
  });
  const error = host.querySelector(".ui-panel-status-error");
  expect(error?.textContent).toContain("This page could not be read");
  expect(error?.textContent).toContain("The file could not be parsed");
  const retry = error?.querySelector<HTMLButtonElement>("button");
  expect(retry?.textContent).toBe("Retry");
  posted.length = 0;
  await act(async () => retry?.click());
  expect(posted).toContainEqual({ type: MessageType.HTML_OUTLINE_READY });
});
