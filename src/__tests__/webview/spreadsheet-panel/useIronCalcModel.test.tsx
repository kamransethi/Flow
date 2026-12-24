/** @jest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

const initMock = jest.fn();
const buildModelFromCsv = jest.fn((..._args: unknown[]) => ({
  free: jest.fn(),
  id: "model",
}));
jest.mock("@ironcalc/workbook", () => ({
  init: (...args: unknown[]) =>
    (initMock as (...a: unknown[]) => unknown)(...args),
  Model: class {
    static fromBytes() {
      return { free: jest.fn() };
    }
  },
}));
jest.mock("../../../webview/spreadsheet-panel/csvModelBridge", () => ({
  buildModelFromCsv: (...args: unknown[]) => buildModelFromCsv(...args),
}));
jest.mock("../../../webview/extensions/contentRenderers/ironCalcEmbed", () => ({
  base64ToBytes: jest.fn(),
}));

import { useIronCalcModel } from "../../../webview/spreadsheet-panel/useIronCalcModel";

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

function Probe() {
  const { model, error, retry } = useIronCalcModel("a,b", "wasm.wasm", null);
  return (
    <div>
      {error ? (
        <span className="error">
          {error}
          <button type="button" onClick={retry}>
            Retry
          </button>
        </span>
      ) : model ? (
        <span className="ready">ready</span>
      ) : (
        <span className="loading">loading</span>
      )}
    </div>
  );
}

const flush = async () => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

it("shows the load error and recovers on Retry after a rejected wasm init", async () => {
  initMock
    .mockRejectedValueOnce(new Error("wasm unavailable"))
    .mockResolvedValueOnce(undefined);
  await act(async () => root.render(<Probe />));
  await flush();
  expect(host.querySelector(".error")?.textContent).toContain(
    "wasm unavailable",
  );
  await act(async () => host.querySelector("button")?.click());
  await flush();
  expect(initMock).toHaveBeenCalledTimes(2);
  expect(host.querySelector(".ready")).not.toBeNull();
});
