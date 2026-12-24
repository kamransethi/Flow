/** @jest-environment jsdom */

import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  SettingsDirtyProvider,
  useReportSettingsDirty,
  useSettingsNavigationGuard,
} from "../../../../webview/chrome/settings/settingsDirtyGuard";
import { confirmDestructive } from "../../../../webview/chrome/settings/confirmDestructive";

jest.mock("../../../../webview/chrome/settings/confirmDestructive", () => ({
  confirmDestructive: jest.fn(),
}));

const confirmMock = confirmDestructive as jest.MockedFunction<
  typeof confirmDestructive
>;

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

function DraftPage() {
  const [draft, setDraft] = useState("");
  useReportSettingsDirty(draft !== "");
  return (
    <input
      data-testid="draft"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
    />
  );
}

function Harness() {
  const [page, setPage] = useState("mcp");
  const { requestNavigate, providerValue } = useSettingsNavigationGuard(
    page,
    setPage,
  );
  return (
    <div>
      <button data-testid="go" onClick={() => void requestNavigate("other")} />
      <span data-testid="page">{page}</span>
      <SettingsDirtyProvider value={providerValue}>
        {page === "mcp" ? <DraftPage /> : <p>other</p>}
      </SettingsDirtyProvider>
    </div>
  );
}

describe("settings dirty navigation guard", () => {
  let container: HTMLDivElement;
  let root: Root;

  const q = (id: string) =>
    container.querySelector(`[data-testid="${id}"]`) as HTMLElement;

  async function typeDraft() {
    const input = q("draft") as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;
    await act(async () => {
      setter?.call(input, "edit");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  const navigate = () =>
    act(async () => {
      q("go").click();
    });

  beforeEach(() => {
    confirmMock.mockReset();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(<Harness />));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("navigates freely when the page is clean", async () => {
    await navigate();
    expect(confirmMock).not.toHaveBeenCalled();
    expect(q("page").textContent).toBe("other");
  });

  it("prompts when dirty and stays with the draft intact on cancel", async () => {
    confirmMock.mockResolvedValue(false);
    await typeDraft();
    await navigate();
    expect(confirmMock).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Discard unsaved changes?",
        confirmLabel: "Discard",
      }),
    );
    expect(q("page").textContent).toBe("mcp");
    expect((q("draft") as HTMLInputElement).value).toBe("edit");
  });

  it("navigates and drops the draft on discard", async () => {
    confirmMock.mockResolvedValue(true);
    await typeDraft();
    await navigate();
    expect(q("page").textContent).toBe("other");
    expect(q("draft")).toBeNull();
  });

  it("does not prompt again after a discard", async () => {
    confirmMock.mockResolvedValue(true);
    await typeDraft();
    await navigate();
    await navigate();
    expect(confirmMock).toHaveBeenCalledTimes(1);
  });
});
