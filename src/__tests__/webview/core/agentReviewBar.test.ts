/**
 * Spec 142, AC 5, 6, 7, 15: review bar and conflict-bar variants.
 *
 * Contract: src/webview/core/agentReviewBar.ts
 *   createAgentReviewBar({ anchor, onOpenDiff, onRevertAll, onAcceptAll }) with
 *   .update({ count, source: string | null, time: string }) and .isVisible().
 *   Renders in the shared bar (ui-unsaved-bar), testId "agent-review-bar".
 * createExternalChangeBar gains `onReviewMerge` and
 *   show({ source: "agent" | "unknown", agentName? }).
 */
import { createAgentReviewBar } from "../../../webview/core/agentReviewBar";
import { createExternalChangeBar } from "../../../webview/core/externalChangeBar";

function labels(root: Element): string[] {
  return [...root.querySelectorAll("button")].map(
    (b) => b.textContent?.trim() || b.getAttribute("aria-label") || "",
  );
}

describe("agent review bar", () => {
  let editorEl: HTMLElement;
  beforeEach(() => {
    document.body.innerHTML = '<div id="editor"></div>';
    editorEl = document.getElementById("editor") as HTMLElement;
  });

  function make() {
    const handlers = {
      onOpenDiff: jest.fn(),
      onRevertAll: jest.fn(),
      onAcceptAll: jest.fn(),
      onFocusPrevious: jest.fn(),
      onFocusNext: jest.fn(),
      onAcceptCurrent: jest.fn(),
      onRevertCurrent: jest.fn(),
      onFocusItem: jest.fn(),
      onDone: jest.fn(),
    };
    const bar = createAgentReviewBar({
      anchor: () => editorEl,
      ...handlers,
    });
    return { bar, ...handlers };
  }
  const q = () =>
    document.querySelector(
      '[data-testid="agent-review-bar"]',
    ) as HTMLElement | null;

  it("shows Review changes, Change X of N, source, and the review actions in order", () => {
    const t = make();
    t.bar.update({ count: 3, source: "Copilot", time: "12:04" });
    const el = q();
    expect(el).not.toBeNull();
    expect(el?.textContent).toContain("Review changes");
    expect(el?.textContent).toContain("Change 1 of 3");
    expect(el?.textContent).toContain("Agent changed 3 blocks");
    expect(el?.textContent).toContain("Copilot");
    expect(labels(el as HTMLElement)).toEqual([
      "Previous change",
      "Next change",
      "Keep",
      "Revert",
      "Open diff",
      "Keep all",
      "Revert all",
      "Done",
    ]);
    const done = el?.querySelector<HTMLButtonElement>(
      '[data-testid="agent-review-done"]',
    );
    expect(done?.className).toContain("primary");
    const revert = el?.querySelector<HTMLButtonElement>(
      '[data-testid="agent-review-revert-current"]',
    );
    expect(revert?.className).toContain("danger");
  });

  it("uses the singular for one block", () => {
    const t = make();
    t.bar.update({ count: 1, source: "Copilot", time: "12:04" });
    expect(q()?.textContent).toContain("Agent changed 1 block");
    expect(q()?.textContent).not.toContain("1 blocks");
  });

  it("falls back to 'An external tool' when the source is unknown", () => {
    const t = make();
    t.bar.update({ count: 2, source: null, time: "12:04" });
    expect(q()?.textContent).toContain("An external tool");
  });

  it("wires every review action", () => {
    const t = make();
    t.bar.update({ count: 2, source: "Copilot", time: "12:04" });
    for (const id of [
      "agent-review-prev",
      "agent-review-next",
      "agent-review-keep",
      "agent-review-revert-current",
      "agent-review-open-diff",
      "agent-review-accept-all",
      "agent-review-revert-all",
      "agent-review-done",
    ]) {
      q()?.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)?.click();
    }
    expect(t.onFocusPrevious).toHaveBeenCalledTimes(1);
    expect(t.onFocusNext).toHaveBeenCalledTimes(1);
    expect(t.onAcceptCurrent).toHaveBeenCalledTimes(1);
    expect(t.onRevertCurrent).toHaveBeenCalledTimes(1);
    expect(t.onOpenDiff).toHaveBeenCalledTimes(1);
    expect(t.onAcceptAll).toHaveBeenCalledTimes(1);
    expect(t.onRevertAll).toHaveBeenCalledTimes(1);
    expect(t.onDone).toHaveBeenCalledTimes(1);
  });

  it("lists changed blocks and focuses one when clicked", () => {
    const t = make();
    t.bar.update({
      count: 2,
      source: "Copilot",
      time: "12:04",
      currentIndex: 1,
      changes: [
        { id: 11, kind: "changed", summary: "A2." },
        { id: 12, kind: "added", summary: "C." },
      ],
    });
    const rows = [
      ...document.querySelectorAll<HTMLButtonElement>(".agent-review-change"),
    ];
    expect(rows).toHaveLength(2);
    expect(
      document.querySelector(".agent-review-changes")?.textContent,
    ).toContain("Changes · 2");
    expect(rows[0].classList.contains("is-current")).toBe(true);
    rows[1].click();
    expect(t.onFocusItem).toHaveBeenCalledWith(12);
  });

  it("disables Revert with the reason for an edited current block", () => {
    const t = make();
    t.bar.update({
      count: 1,
      source: "Copilot",
      time: "12:04",
      revertDisabledReason: "You edited this block",
    });
    const revert = q()?.querySelector<HTMLButtonElement>(
      '[data-testid="agent-review-revert-current"]',
    );
    expect(revert?.disabled).toBe(true);
    expect(revert?.textContent).toContain("You edited this block");
  });

  it("a count of 0 removes the bar (AC 6, 7)", () => {
    const t = make();
    t.bar.update({ count: 2, source: "Copilot", time: "12:04" });
    t.bar.update({ count: 0, source: "Copilot", time: "12:04" });
    expect(q()).toBeNull();
    expect(t.bar.isVisible()).toBe(false);
  });

  it("update keeps a single bar and re-counts", () => {
    const t = make();
    t.bar.update({ count: 3, source: "Copilot", time: "12:04" });
    t.bar.update({ count: 2, source: "Copilot", time: "12:04" });
    expect(
      document.querySelectorAll('[data-testid="agent-review-bar"]'),
    ).toHaveLength(1);
    expect(q()?.textContent).toContain("Agent changed 2 blocks");
  });

  it("carries no literal colours or sizes inline", () => {
    const t = make();
    t.bar.update({ count: 2, source: "Copilot", time: "12:04" });
    expect(q()?.outerHTML).not.toMatch(
      /style="[^"]*(#[0-9a-f]{3,8}|rgb\(|px)/i,
    );
  });
});

describe("external change bar conflict variants (AC 15)", () => {
  let editorEl: HTMLElement;
  beforeEach(() => {
    document.body.innerHTML = '<div id="editor"></div>';
    editorEl = document.getElementById("editor") as HTMLElement;
  });
  function make() {
    const onReload = jest.fn();
    const onKeepMine = jest.fn();
    const onReviewMerge = jest.fn();
    const bar = createExternalChangeBar({
      anchor: () => editorEl,
      onReload,
      onKeepMine,
      onReviewMerge,
    } as Parameters<typeof createExternalChangeBar>[0]);
    return {
      show: (o: unknown) =>
        (bar as unknown as { show(o: unknown): void }).show(o),
      onReload,
      onReviewMerge,
    };
  }
  const el = () =>
    document.querySelector(
      '[data-testid="external-change-bar"]',
    ) as HTMLElement;

  it("agent source shows Keep mine, Take theirs, Review changes", () => {
    const t = make();
    t.show({ source: "agent", agentName: "Copilot" });
    expect(el().textContent).toContain(
      "The agent changed this file while you were editing",
    );
    expect(labels(el())).toEqual([
      "Keep mine",
      "Take theirs",
      "Review changes",
    ]);
    const buttons = el().querySelectorAll("button");
    expect(buttons[2].className).toContain("primary");
    buttons[1].click();
    buttons[2].click();
    expect(t.onReload).toHaveBeenCalledTimes(1);
    expect(t.onReviewMerge).toHaveBeenCalledTimes(1);
  });

  it("unknown source keeps 'File changed on disk' with Reload, Keep mine, Review changes", () => {
    const t = make();
    t.show({ source: "unknown" });
    expect(el().textContent).toContain("File changed on disk");
    const l = labels(el());
    expect(l).toEqual(
      expect.arrayContaining(["Reload", "Keep mine", "Review changes"]),
    );
    expect(l).not.toContain("Take theirs");
  });
});
