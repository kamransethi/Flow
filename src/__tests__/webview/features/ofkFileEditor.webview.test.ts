/** @jest-environment jsdom */
const requestOfkRender = jest.fn();
jest.mock("../../../webview/extensions/ofkRenderClient", () => ({
  requestOfkRender: (...args: unknown[]) => requestOfkRender(...args),
}));

import { mountOfkFileEditor } from "../../../webview/features/ofkFileEditor";

const initialResult = (overrides: Record<string, unknown> = {}) => ({
  svg: null,
  family: "",
  views: [],
  view: null,
  problems: [],
  ...overrides,
});
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  jest.clearAllMocks();
  document.body.innerHTML = "";
});

it("shows a spinner while rendering, then InlineError with Retry and no raw text", async () => {
  requestOfkRender
    .mockResolvedValueOnce(initialResult({ unavailable: "engine missing" }))
    .mockResolvedValueOnce(
      initialResult({
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>',
      }),
    );
  const root = document.createElement("div");
  document.body.appendChild(root);
  mountOfkFileEditor(root, "a -> b", "flow.ofk");
  expect(root.querySelector(".ui-spinner")).not.toBeNull();
  await flush();
  const error = root.querySelector(".ui-inline-error");
  expect(error?.textContent).toContain(
    "OpenFlowKit could not render this diagram",
  );
  expect(error?.textContent).toContain("engine missing");
  const retry = error?.querySelector<HTMLButtonElement>("button");
  expect(retry?.textContent).toBe("Retry");
  retry!.click();
  await flush();
  expect(requestOfkRender).toHaveBeenCalledTimes(2);
  expect(root.querySelector(".cli-diagram-preview svg")).not.toBeNull();
});
