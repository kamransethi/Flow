import {
  DialogSystem,
  lockBodyScroll,
  openPromiseDialog,
} from "../../webview/core/dialogSystem";

describe("DialogSystem", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  describe("open()", () => {
    it("appends overlay to body", () => {
      const handle = DialogSystem.open({});
      expect(document.body.contains(handle.overlay)).toBe(true);
      handle.close();
    });

    it('creates dialog with role="dialog" and aria-modal', () => {
      const handle = DialogSystem.open({});
      expect(handle.dialog.getAttribute("role")).toBe("dialog");
      expect(handle.dialog.getAttribute("aria-modal")).toBe("true");
      handle.close();
    });

    it("sets aria-labelledby when title is provided", () => {
      const handle = DialogSystem.open({ title: "Test Title" });
      const titleId = handle.dialog.getAttribute("aria-labelledby");
      expect(titleId).toBeTruthy();
      const titleEl = handle.dialog.querySelector(`#${titleId}`);
      expect(titleEl?.textContent).toBe("Test Title");
      handle.close();
    });

    it("does NOT set aria-labelledby when no title", () => {
      const handle = DialogSystem.open({});
      expect(handle.dialog.getAttribute("aria-labelledby")).toBeNull();
      handle.close();
    });

    it("creates body and actions elements", () => {
      const handle = DialogSystem.open({});
      expect(handle.dialog.querySelector(".dialog-body")).toBeTruthy();
      expect(handle.dialog.querySelector(".dialog-actions")).toBeTruthy();
      handle.close();
    });

    it("applies size variant class", () => {
      const handle = DialogSystem.open({ size: "lg" });
      expect(handle.dialog.classList.contains("dialog-lg")).toBe(true);
      handle.close();
    });

    it("applies custom dialogClass", () => {
      const handle = DialogSystem.open({ dialogClass: "my-special-dialog" });
      expect(handle.dialog.classList.contains("my-special-dialog")).toBe(true);
      handle.close();
    });
  });

  describe("close()", () => {
    it("removes overlay from DOM", () => {
      const handle = DialogSystem.open({});
      handle.close();
      expect(document.body.contains(handle.overlay)).toBe(false);
    });

    it("calls onClose callback", () => {
      const onClose = jest.fn();
      const handle = DialogSystem.open({ onClose });
      handle.close();
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("is idempotent — calling close twice does not error", () => {
      const onClose = jest.fn();
      const handle = DialogSystem.open({ onClose });
      handle.close();
      handle.close();
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("does NOT close on backdrop click (prevents accidental dismissal)", () => {
      // Regression test: dialogs used to close on any click that reached the
      // overlay (i.e. outside the dialog box), silently discarding in-progress
      // input. Backdrop clicks must now be a no-op — only Cancel/Close or
      // Escape may dismiss a dialog.
      const onClose = jest.fn();
      const handle = DialogSystem.open({ onClose });
      handle.overlay.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      expect(onClose).not.toHaveBeenCalled();
      expect(document.body.contains(handle.overlay)).toBe(true);
      handle.close();
    });

    it("does not close when clicking inside dialog", () => {
      const onClose = jest.fn();
      const handle = DialogSystem.open({ onClose });
      handle.dialog.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      expect(onClose).not.toHaveBeenCalled();
      handle.close();
    });

    it("closes on Escape key", () => {
      const onClose = jest.fn();
      const handle = DialogSystem.open({ onClose });
      handle.overlay.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(document.body.contains(handle.overlay)).toBe(false);
    });
  });

  describe("background scroll lock", () => {
    // Regression test: the dimmed backdrop behind an open dialog used to
    // leave the editor document underneath fully scrollable (no `overflow`
    // was ever set on `body`), so scrolling/panning while a dialog was open
    // visibly scrolled the dimmed content behind it.
    it("locks body scroll while open and unlocks on close", () => {
      const handle = DialogSystem.open({});
      expect(document.body.classList.contains("dialog-scroll-lock")).toBe(true);
      handle.close();
      expect(document.body.classList.contains("dialog-scroll-lock")).toBe(
        false,
      );
    });

    it("keeps the lock while a second (stacked) dialog is still open", () => {
      const first = DialogSystem.open({});
      const second = DialogSystem.open({});
      first.close();
      expect(document.body.classList.contains("dialog-scroll-lock")).toBe(true);
      second.close();
      expect(document.body.classList.contains("dialog-scroll-lock")).toBe(
        false,
      );
    });

    it("lockBodyScroll() is idempotent-safe — calling the release twice does not under-count", () => {
      const release = lockBodyScroll();
      release();
      release();
      expect(document.body.classList.contains("dialog-scroll-lock")).toBe(
        false,
      );
    });
  });

  describe("button()", () => {
    it("creates a button element", () => {
      const btn = DialogSystem.button("primary", "OK", () => {});
      expect(btn.tagName).toBe("BUTTON");
      expect(btn.textContent).toBe("OK");
      expect(btn.type).toBe("button");
    });

    it("applies correct CSS class", () => {
      expect(
        DialogSystem.button("primary", "", () => {}).classList.contains(
          "ui-button-primary",
        ),
      ).toBe(true);
      expect(
        DialogSystem.button("secondary", "", () => {}).classList.contains(
          "ui-button-secondary",
        ),
      ).toBe(true);
      expect(
        DialogSystem.button("danger", "", () => {}).classList.contains(
          "ui-button-danger",
        ),
      ).toBe(true);
      expect(
        DialogSystem.button("ghost", "", () => {}).classList.contains(
          "ui-button-ghost",
        ),
      ).toBe(true);
    });

    it("calls onClick when clicked", () => {
      const onClick = jest.fn();
      const btn = DialogSystem.button("primary", "Click", onClick);
      btn.click();
      expect(onClick).toHaveBeenCalledTimes(1);
    });
  });

  describe("field()", () => {
    it("creates a labelled input", () => {
      const { field, input } = DialogSystem.field("Username");
      const label = field.querySelector("label");
      expect(label?.textContent).toBe("Username");
      expect(label?.htmlFor).toBe(input.id);
      expect(input.tagName).toBe("INPUT");
    });

    it("sets placeholder and value", () => {
      const { input } = DialogSystem.field("Name", {
        placeholder: "hint",
        value: "Alice",
      });
      expect(input.placeholder).toBe("hint");
      expect(input.value).toBe("Alice");
    });

    it("renders hint text when provided", () => {
      const { field } = DialogSystem.field("Name", { hint: "Must be unique" });
      const hint = field.querySelector(".field-hint");
      expect(hint?.textContent).toBe("Must be unique");
    });

    it("uses provided id for input", () => {
      const { input } = DialogSystem.field("Name", { id: "my-input" });
      expect(input.id).toBe("my-input");
    });
  });

  describe("openPromiseDialog()", () => {
    it("resolves with the value passed to settle() and removes the overlay", async () => {
      const promise = openPromiseDialog<"ok" | null>(
        { title: "Confirm", defaultValue: null },
        ({ actions, settle }) => {
          actions.appendChild(
            DialogSystem.button("primary", "OK", () => settle("ok")),
          );
        },
      );

      (
        document.querySelector(".ui-button-primary") as HTMLButtonElement
      ).click();

      await expect(promise).resolves.toBe("ok");
      expect(document.querySelector(".overlay")).toBeNull();
    });

    it("resolves with defaultValue when dismissed via Escape", async () => {
      const promise = openPromiseDialog<"ok" | null>(
        { title: "Confirm", defaultValue: null },
        ({ actions, settle }) => {
          actions.appendChild(
            DialogSystem.button("primary", "OK", () => settle("ok")),
          );
        },
      );

      const overlay = document.querySelector(".overlay")!;
      overlay.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );

      await expect(promise).resolves.toBeNull();
    });

    it("settles exactly once — a second settle() is a no-op", async () => {
      let settleFn: (v: string) => void = () => {};
      const promise = openPromiseDialog<string>(
        { title: "Confirm", defaultValue: "default" },
        ({ settle }) => {
          settleFn = settle;
        },
      );

      settleFn("first");
      settleFn("second");

      await expect(promise).resolves.toBe("first");
    });

    it("runs onCleanup exactly once regardless of settle path", async () => {
      const onCleanup = jest.fn();
      const promise = openPromiseDialog<string>(
        { title: "Confirm", defaultValue: "cancel", onCleanup },
        ({ actions, settle }) => {
          actions.appendChild(
            DialogSystem.button("primary", "OK", () => settle("ok")),
          );
        },
      );

      (
        document.querySelector(".ui-button-primary") as HTMLButtonElement
      ).click();
      await promise;

      expect(onCleanup).toHaveBeenCalledTimes(1);
    });
  });

  describe("focus trap", () => {
    it("traps Tab at the last focusable element, cycling to first", () => {
      const handle = DialogSystem.open({});
      const body = handle.dialog.querySelector<HTMLElement>(".dialog-body")!;

      const btn1 = document.createElement("button");
      const btn2 = document.createElement("button");
      body.appendChild(btn1);
      body.appendChild(btn2);

      btn2.focus();
      const tabEvent = new KeyboardEvent("keydown", {
        key: "Tab",
        bubbles: true,
      });
      Object.defineProperty(tabEvent, "shiftKey", { value: false });
      const preventDefault = jest.spyOn(tabEvent, "preventDefault");
      handle.dialog.dispatchEvent(tabEvent);
      expect(preventDefault).toHaveBeenCalled();

      handle.close();
    });
  });
});
