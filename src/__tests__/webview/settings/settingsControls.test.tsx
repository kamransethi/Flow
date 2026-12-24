/** @jest-environment jsdom */

import { renderToStaticMarkup } from "react-dom/server";
import { AsyncActionButton } from "../../../webview/chrome/settings/AsyncActionButton";

describe("AsyncActionButton", () => {
  it("shows the idle label and is enabled when not busy", () => {
    const html = renderToStaticMarkup(
      <AsyncActionButton
        idleLabel="Test Connection"
        busyLabel="Testing…"
        busy={false}
        onClick={() => {}}
      />,
    );
    expect(html).toContain("Test Connection");
    expect(html).not.toContain("disabled");
  });

  it("swaps to the busy label and disables while busy", () => {
    const html = renderToStaticMarkup(
      <AsyncActionButton
        idleLabel="Install"
        busyLabel="Installing…"
        busy={true}
        onClick={() => {}}
      />,
    );
    expect(html).toContain("Installing…");
    expect(html).toContain("disabled");
    expect(html).toContain('aria-busy="true"');
  });

  it("disables when the extra disabled condition is set even if idle", () => {
    const html = renderToStaticMarkup(
      <AsyncActionButton
        idleLabel="Test"
        busyLabel="Testing…"
        busy={false}
        disabled
        onClick={() => {}}
      />,
    );
    expect(html).toContain("disabled");
  });
});
