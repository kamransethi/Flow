/** @jest-environment jsdom */

jest.mock("@excalidraw/excalidraw/dist/prod/index.css", () => ({}), {
  virtual: true,
});
jest.mock("@excalidraw/excalidraw", () => ({
  Excalidraw: () => null,
  FONT_FAMILY: { Helvetica: 2, Nunito: 6 },
  MainMenu: Object.assign(() => null, {
    DefaultItems: new Proxy({}, { get: () => () => null }),
  }),
  serializeAsJSON: () => "",
  exportToSvg: async () => null,
  convertToExcalidrawElements: (e: unknown) => e,
  CaptureUpdateAction: { NEVER: "NEVER" },
}));
jest.mock("@excalidraw/mermaid-to-excalidraw", () => ({
  parseMermaidToExcalidraw: jest.fn(),
}));

import { parseSnapshot } from "../../../webview/excalidraw-panel/ExcalidrawApp";

describe("Excalidraw new-drawing defaults", () => {
  it("draws in Nunito with no sloppiness", () => {
    const { appState } = parseSnapshot("") as {
      appState: Record<string, unknown>;
    };
    expect(appState.currentItemFontFamily).toBe(6);
    expect(appState.currentItemRoughness).toBe(0);
  });

  it("lets a stored drawing's own settings win", () => {
    const stored = JSON.stringify({
      elements: [],
      appState: { currentItemFontFamily: 2, currentItemRoughness: 1 },
    });
    const { appState } = parseSnapshot(stored) as {
      appState: Record<string, unknown>;
    };
    expect(appState.currentItemFontFamily).toBe(2);
    expect(appState.currentItemRoughness).toBe(1);
  });
});
