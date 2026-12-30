import type { Frame, Page } from "@playwright/test";

/**
 * Wait for fonts and two animation frames so layout/React commits have
 * settled, without a fixed time delay.
 */
export async function settle(target: Page | Frame, frames = 2): Promise<void> {
  const evaluate = target.evaluate.bind(target) as Page["evaluate"];
  await evaluate(() => document.fonts.ready);
  await evaluate(
    (count) =>
      new Promise<void>((resolve) => {
        let left = count;
        const step = () => {
          left -= 1;
          if (left <= 0) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    frames,
  );
}
