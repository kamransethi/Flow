/** @jest-environment jsdom */

/**
 * Drawing panel in the .excalidraw custom editor (spec 125 WP-C2, P-22):
 * opening never marks the file dirty, real scene changes are reported for
 * VS Code's dirty state, and a revert is applied in place.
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

let scene = "scene-0";
const fakeApi = {
  getSceneElements: () => [],
  getSceneElementsIncludingDeleted: () => [{ id: "e1" }],
  getAppState: () => ({}),
  getFiles: () => ({}),
  updateScene: jest.fn(),
  addFiles: jest.fn(),
};
let lastProps: {
  onChange?: (...args: unknown[]) => void;
  theme?: string;
  UIOptions?: { canvasActions?: { toggleTheme?: boolean } };
} = {};

jest.mock("@excalidraw/excalidraw/dist/prod/index.css", () => ({}), {
  virtual: true,
});
jest.mock("@excalidraw/excalidraw", () => {
  const MainMenu = Object.assign(() => null, {
    DefaultItems: new Proxy({}, { get: () => () => null }),
  });
  return {
    Excalidraw: (props: {
      excalidrawAPI?: (api: unknown) => void;
      onChange?: () => void;
    }) => {
      lastProps = props;
      props.excalidrawAPI?.(fakeApi);
      return <div className="excalidraw" />;
    },
    FONT_FAMILY: { Helvetica: 2, Nunito: 6 },
    MainMenu,
    serializeAsJSON: () => scene,
    exportToSvg: async () => document.createElementNS("", "svg"),
    convertToExcalidrawElements: (e: unknown) => e,
    CaptureUpdateAction: { NEVER: "NEVER" },
  };
});
jest.mock("@excalidraw/mermaid-to-excalidraw", () => ({
  parseMermaidToExcalidraw: jest.fn(),
}));

import { ExcalidrawApp } from "../../../webview/excalidraw-panel/ExcalidrawApp";

// A matchMedia whose resolution query can be fired, standing in for the
// webview's devicePixelRatio settling or changing after first paint.
const resolutionListeners = new Set<() => void>();
window.matchMedia = ((query: string) => ({
  media: query,
  addEventListener: (_: string, fn: () => void) => resolutionListeners.add(fn),
  removeEventListener: (_: string, fn: () => void) =>
    resolutionListeners.delete(fn),
})) as unknown as typeof window.matchMedia;

let host: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  jest.useFakeTimers();
  posted.length = 0;
  scene = "scene-0";
  fakeApi.updateScene.mockClear();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root.render(
      <ExcalidrawApp
        snapshot='{"elements":[]}'
        requestId="file:///a.excalidraw"
        theme="dark"
        mode="file"
      />,
    );
  });
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  jest.useRealTimers();
});

function change(): void {
  act(() => {
    lastProps.onChange?.([], {}, {});
    jest.advanceTimersByTime(250);
  });
}

const changes = () =>
  posted.filter((m) => m.type === MessageType.DRAWING_DOCUMENT_CHANGED);

it("follows the Flow theme with Excalidraw's own theme toggle hidden", () => {
  expect(lastProps.theme).toBe("dark");
  expect(lastProps.UIOptions?.canvasActions?.toggleTheme).toBe(false);
});

it("does not report the scene it opened with (no dirty on open)", () => {
  change();
  expect(changes()).toEqual([]);
});

it("reports a real scene change once", () => {
  change(); // baseline
  scene = "scene-1";
  change();
  change(); // unchanged
  expect(changes()).toEqual([
    { type: MessageType.DRAWING_DOCUMENT_CHANGED, snapshot: "scene-1" },
  ]);
});

it("applies a host update (revert) in place without reporting it back", () => {
  change(); // baseline
  act(() => {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.DRAWING_DOCUMENT_UPDATE,
          snapshot: '{"elements":[{"id":"x"}]}',
        },
      }),
    );
  });
  expect(fakeApi.updateScene).toHaveBeenCalledWith(
    expect.objectContaining({
      elements: [{ id: "x" }],
      captureUpdate: "NEVER",
    }),
  );
  scene = "scene-reverted";
  change(); // the scene after the update is the new baseline
  expect(changes()).toEqual([]);
});

it("Cmd/Ctrl+S reports a pending change before VS Code saves", () => {
  change(); // baseline
  scene = "scene-2";
  act(() => {
    lastProps.onChange?.([], {}, {});
  });
  expect(changes()).toEqual([]);
  act(() => {
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "s", metaKey: true }),
    );
  });
  expect(changes()).toEqual([
    { type: MessageType.DRAWING_DOCUMENT_CHANGED, snapshot: "scene-2" },
  ]);
});

it("keeps dirty and shows the error when a file save fails, then clears on success", async () => {
  change(); // baseline
  scene = "scene-3";
  change();
  await act(async () => {
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "s", ctrlKey: true }),
    );
  });
  expect(posted.some((m) => m.type === MessageType.DRAWING_DOCUMENT_SAVE)).toBe(
    true,
  );
  await act(async () => {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.DRAWING_DOCUMENT_SAVED,
          ok: false,
          error: "The drawing could not be saved: disk full",
        },
      }),
    );
  });
  expect(host.querySelector(".ui-panel-shell-tag")?.textContent).toBe(
    "Unsaved",
  );
  expect(host.textContent).toContain("The drawing was not saved");

  await act(async () => {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { type: MessageType.DRAWING_DOCUMENT_SAVED, ok: true },
      }),
    );
  });
  expect(host.querySelector(".ui-panel-shell-tag")?.textContent).toBe("Saved");
});

it("redraws the scene when the pixel ratio changes, without reporting it", () => {
  change(); // baseline
  fakeApi.updateScene.mockClear();
  act(() => [...resolutionListeners].forEach((fn) => fn()));
  expect(fakeApi.updateScene).toHaveBeenCalledWith({
    elements: [{ id: "e1" }],
    captureUpdate: "NEVER",
  });
  change(); // scene content unchanged
  expect(changes()).toEqual([]);
});
