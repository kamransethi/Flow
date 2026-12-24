import { installDialogPolyfill } from "./dialogPolyfill";

installDialogPolyfill();

export const tick = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

export function openDialog(): HTMLDialogElement | null {
  return document.querySelector<HTMLDialogElement>("dialog.ui-dialog");
}

export function dialogTitle(): string {
  return document.querySelector(".ui-dialog-title")?.textContent ?? "";
}

export function footerLabels(): { start: string[]; end: string[] } {
  const labels = (selector: string): string[] =>
    Array.from(
      document.querySelectorAll<HTMLElement>(`${selector} > button`),
    ).map((b) => b.textContent?.trim() ?? "");
  return {
    start: labels(".ui-dialog-footer-start"),
    end: labels(".ui-dialog-footer-end"),
  };
}

export function primaryButton(): HTMLButtonElement {
  return document.querySelector<HTMLButtonElement>(
    '.ui-dialog-footer button[type="submit"]',
  )!;
}

export function cancelButton(label = "Cancel"): HTMLButtonElement {
  return Array.from(
    document.querySelectorAll<HTMLButtonElement>(".ui-dialog-footer button"),
  ).find((b) => b.textContent?.trim() === label)!;
}

export function pressEscape(): void {
  openDialog()!.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
}

export function clickBackdrop(): void {
  const dlg = openDialog()!;
  dlg.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  dlg.dispatchEvent(new MouseEvent("click", { bubbles: true }));
}

/** Shared Flow dialog assertions that hold for every migrated dialog. */
export function expectFlowFooter(
  primary: string,
  options: { cancel?: string; secondary?: string[] } = {},
): void {
  const cancel = options.cancel ?? "Cancel";
  const { end } = footerLabels();
  expect(
    document.querySelectorAll('.ui-dialog-footer button[type="submit"]'),
  ).toHaveLength(1);
  expect(
    document.querySelectorAll(".ui-dialog-footer .ui-button-primary"),
  ).toHaveLength(1);
  expect(primaryButton().textContent?.trim()).toBe(primary);
  expect(end).toEqual([cancel, ...(options.secondary ?? []), primary]);
}

/** Escape cancels and backdrop clicks do nothing. Call with a dialog open. */
export async function expectEscapeCancelsBackdropInert(
  settled: () => boolean,
): Promise<void> {
  clickBackdrop();
  await tick();
  expect(settled()).toBe(false);
  expect(openDialog()).not.toBeNull();
  pressEscape();
  await tick();
  expect(settled()).toBe(true);
  expect(openDialog()).toBeNull();
}
