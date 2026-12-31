/** @jest-environment jsdom */

/**
 * Drawing block panel shows the host's save-result error as an alert and
 * keeps the drawing open so edits are not lost (spec 275).
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MessageType } from "../../../shared/messageTypes";

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const posted: Array<Record<string, unknown>> = [];
jest.mock("../../../webview/utils/vscodeApi", () => ({
  getVscodeApi: () => ({
    postMessage: (m: Record<string, unknown>) => posted.push(m),
  }),
}));

const fakeApi = {
  getSceneElements: () => [],
  getSceneElementsIncludingDeleted: () => [],
  getAppState: () => ({}),
  getFiles: () => ({}),
  updateScene: jest.fn(),
  addFiles: jest.fn(),
};

jest.mock("@excalidraw/excalidraw/dist/prod/index.css", () => ({}), {
  virtual: true,
});
jest.mock("@excalidraw/excalidraw", () => {
  const MainMenu = Object.assign(() => null, {
    DefaultItems: new Proxy({}, { get: () => () => null }),
  });
  return {
    Excalidraw: (props: { excalidrawAPI?: (api: unknown) => void }) => {
      props.excalidrawAPI?.(fakeApi);
      return <div className="excalidraw" />;
    },
    FONT_FAMILY: { Helvetica: 2, Nunito: 6 },
    MainMenu,
    serializeAsJSON: () => '{"elements":[]}',
    exportToSvg: async () => document.createElementNS("", "svg"),
    convertToExcalidrawElements: (e: unknown) => e,
    CaptureUpdateAction: { NEVER: "NEVER" },
  };
});
jest.mock("@excalidraw/mermaid-to-excalidraw", () => ({
  parseMermaidToExcalidraw: jest.fn(),
}));

import { ExcalidrawApp } from "../../../webview/excalidraw-panel/ExcalidrawApp";

window.matchMedia = ((query: string) => ({
  media: query,
  addEventListener: () => {},
  removeEventListener: () => {},
})) as unknown as typeof window.matchMedia;

let host: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  posted.length = 0;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root.render(
      <ExcalidrawApp
        snapshot='{"elements":[]}'
        requestId="r1"
        theme="light"
        mode="block"
      />,
    );
  });
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

it("shows a host apply failure as an alert and leaves the panel open", async () => {
  const apply = host.querySelector<HTMLButtonElement>(
    '[data-slot="actions"] .ui-button-primary',
  );
  expect(apply?.textContent).toContain("Apply to note");
  await act(async () => apply?.click());
  expect(posted.some((m) => m.type === MessageType.EXCALIDRAW_PANEL_SAVE)).toBe(
    true,
  );

  await act(async () => {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.EXCALIDRAW_PANEL_SAVE_RESULT,
          requestId: "r1",
          ok: false,
          error: "The diagram block in the note changed. Nothing was saved.",
        },
      }),
    );
  });

  const alert = host.querySelector('[role="alert"]');
  expect(alert?.textContent).toContain("The drawing was not saved");
  expect(alert?.textContent).toContain(
    "The diagram block in the note changed. Nothing was saved.",
  );
  expect(
    host.querySelector('[data-slot="actions"] .ui-button-primary'),
  ).not.toBeNull();
});
