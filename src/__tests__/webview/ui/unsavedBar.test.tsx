/** @jest-environment jsdom */

import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { UnsavedBar } from "../../../webview/components/UnsavedBar";
import {
  SettingsDirtyProvider,
  useSettingsNavigationGuard,
} from "../../../webview/chrome/settings/settingsDirtyGuard";
import { confirmDestructive } from "../../../webview/chrome/settings/confirmDestructive";

jest.mock("../../../webview/chrome/settings/confirmDestructive", () => ({
  confirmDestructive: jest.fn(),
}));
const confirmMock = confirmDestructive as jest.MockedFunction<
  typeof confirmDestructive
>;

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

function Page({ onApply }: { onApply: () => void }) {
  const [draft, setDraft] = useState("");
  return (
    <div>
      <input
        data-testid="draft"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
      />
      {draft !== "" && (
        <UnsavedBar
          testId="bar"
          message="Unsaved changes."
          primaryLabel="Apply"
          onPrimary={onApply}
          onDiscard={() => setDraft("")}
        />
      )}
    </div>
  );
}

function Harness({ onApply }: { onApply: () => void }) {
  const [page, setPage] = useState("a");
  const { requestNavigate, providerValue } = useSettingsNavigationGuard(
    page,
    setPage,
  );
  return (
    <div>
      <button data-testid="go" onClick={() => void requestNavigate("b")} />
      <span data-testid="page">{page}</span>
      <SettingsDirtyProvider value={providerValue}>
        {page === "a" ? <Page onApply={onApply} /> : <p>other</p>}
      </SettingsDirtyProvider>
    </div>
  );
}

describe("UnsavedBar", () => {
  let container: HTMLDivElement;
  let root: Root;
  const onApply = jest.fn();
  const q = (id: string) =>
    container.querySelector<HTMLElement>(`[data-testid="${id}"]`);

  async function typeDraft() {
    const input = q("draft") as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!;
    await act(async () => {
      setter.call(input, "edit");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }
  const navigate = () => act(async () => q("go")!.click());

  beforeEach(() => {
    confirmMock.mockReset();
    onApply.mockReset();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(<Harness onApply={onApply} />));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("puts Discard (danger: it throws the draft away) before one primary, last on the right", async () => {
    await typeDraft();
    const btns = Array.from(q("bar")!.querySelectorAll("button"));
    expect(btns.map((b) => b.textContent)).toEqual(["Discard", "Apply"]);
    expect(btns[0].className).toContain("ui-button-danger");
    expect(btns[1].className).toContain("ui-button-primary");
    expect(q("bar")!.textContent).toContain("Unsaved changes.");
  });

  it("runs the primary action", async () => {
    await typeDraft();
    await act(async () => q("bar")!.querySelectorAll("button")[1].click());
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it("marks the page dirty so leaving asks first", async () => {
    confirmMock.mockResolvedValue(false);
    await typeDraft();
    await navigate();
    expect(confirmMock).toHaveBeenCalledTimes(1);
    expect(q("page")!.textContent).toBe("a");
  });

  it("Discard clears the draft and the dirty flag", async () => {
    await typeDraft();
    await act(async () => q("bar")!.querySelector("button")!.click());
    expect((q("draft") as HTMLInputElement).value).toBe("");
    expect(q("bar")).toBeNull();
    await navigate();
    expect(confirmMock).not.toHaveBeenCalled();
    expect(q("page")!.textContent).toBe("b");
  });
});

describe("UnsavedBar primary states", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("shows the busy label, disables both buttons and marks aria-busy", () => {
    act(() =>
      root.render(
        <UnsavedBar
          message="m"
          primaryLabel="Apply"
          busyLabel="Applying…"
          busy
          onPrimary={() => undefined}
          onDiscard={() => undefined}
        />,
      ),
    );
    const [discard, primary] = Array.from(container.querySelectorAll("button"));
    expect(primary.textContent).toBe("Applying…");
    expect(primary.disabled).toBe(true);
    expect(primary.getAttribute("aria-busy")).toBe("true");
    expect(discard.disabled).toBe(true);
  });

  it("explains a disabled primary", () => {
    act(() =>
      root.render(
        <UnsavedBar
          message="m"
          primaryLabel="Apply"
          primaryDisabled
          primaryDisabledReason="Enable credentials first"
          onPrimary={() => undefined}
          onDiscard={() => undefined}
        />,
      ),
    );
    const primary = container.querySelectorAll("button")[1];
    expect(primary.disabled).toBe(true);
    expect(primary.title).toBe("Enable credentials first");
  });
});
