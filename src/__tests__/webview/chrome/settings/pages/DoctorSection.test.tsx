/** @jest-environment jsdom */

/**
 * Follows the established pattern in settingsControls.test.tsx: static-markup
 * rendering assertions (this codebase has no @testing-library/react, and
 * renderToStaticMarkup strips event handlers, so click-wiring is verified by
 * the plan's manual smoke check, not here).
 */
import { renderToStaticMarkup } from "react-dom/server";
import { DoctorSection } from "../../../../../webview/chrome/settings/pages/DoctorSection";

describe("DoctorSection", () => {
  it("renders a row per check with its label, status, and fix hint", () => {
    const html = renderToStaticMarkup(
      <DoctorSection
        settings={{
          _doctorResults: [
            { id: "a", label: "Check A", status: "pass", detail: "ok" },
            {
              id: "b",
              label: "Check B",
              status: "fail",
              detail: "bad",
              fixHint: "do X",
            },
          ],
        }}
        onRunDoctorChecks={() => {}}
      />,
    );

    expect(html).toContain("Check A");
    expect(html).toContain("Check B");
    expect(html).toContain("do X");
  });

  it("renders each check's one-line description", () => {
    const html = renderToStaticMarkup(
      <DoctorSection
        settings={{
          _doctorResults: [
            {
              id: "ollama-reachable",
              label: "Ollama server",
              description:
                "Offline AI platform required for non-VS Code use of AI features",
              status: "pass",
              detail: "ok",
            },
          ],
        }}
        onRunDoctorChecks={() => {}}
      />,
    );

    expect(html).toContain(
      "Offline AI platform required for non-VS Code use of AI features",
    );
  });

  it("renders a 'Re-run Diagnostics' button", () => {
    const html = renderToStaticMarkup(
      <DoctorSection settings={{}} onRunDoctorChecks={() => {}} />,
    );

    expect(html).toContain("Re-run Diagnostics");
  });

  it("shows 'Running…' while a run is in progress", () => {
    const html = renderToStaticMarkup(
      <DoctorSection
        settings={{ _doctorRunning: true }}
        onRunDoctorChecks={() => {}}
      />,
    );

    expect(html).toContain("Running…");
  });

  it("shows each fix command with a copy button", () => {
    const html = renderToStaticMarkup(
      <DoctorSection
        settings={{
          _doctorResults: [
            {
              id: "brew-taps-trusted",
              label: "Homebrew taps trusted (macOS)",
              status: "fail",
              detail: "untrusted",
              fixHint: "plain text hint",
              fix: {
                commands: ["brew doctor"],
                docsUrl: "https://example.test/docs",
                note: "Check your Homebrew setup.",
              },
            },
          ],
        }}
        onRunDoctorChecks={() => {}}
      />,
    );

    expect(html).toContain("brew doctor");
    expect(html).toContain("Copy");
    expect(html).toContain("Check your Homebrew setup.");
    expect(html).not.toContain("plain text hint");
  });

  it("hides the fix block when the check passes", () => {
    const html = renderToStaticMarkup(
      <DoctorSection
        settings={{
          _doctorResults: [
            {
              id: "x",
              label: "X",
              status: "pass",
              detail: "ok",
              fix: { commands: ["brew doctor"], docsUrl: "https://e.test" },
            },
          ],
        }}
        onRunDoctorChecks={() => {}}
      />,
    );
    expect(html).not.toContain("brew doctor");
  });
});
