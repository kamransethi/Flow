/** @jest-environment jsdom */
/** Spec 143 AC12: the Inspector offers a "Local graph" tab. */
import { listInspectorTabs } from "../../../webview/core/inspectorTabs";

describe("Inspector local graph tab", () => {
  it("registers a Local graph tab alongside Outline, Front matter and Links", async () => {
    await import("../../../webview/features/inspector/registerTabs");
    const labels = listInspectorTabs().map((t) => t.label);
    expect(labels).toEqual(
      expect.arrayContaining(["Outline", "Front matter", "Links"]),
    );
    expect(labels.some((l) => /local graph/i.test(l))).toBe(true);
  });
});
