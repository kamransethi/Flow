import type { ViewMode } from "../../../webview/graph-panel/foam/lib/types";

describe("ViewMode", () => {
  it("accepts the two known view modes", () => {
    const modes: ViewMode[] = ["2d", "3d"];
    expect(modes).toHaveLength(2);
  });
});
