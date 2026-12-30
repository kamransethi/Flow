/**
 * Shared primary/danger button contract across the webview surfaces (spec
 * 260): blue/white semibold primary actions with shared icons, red-tinted
 * bordered danger actions with matching red icons, and the evidence capture
 * for every changed surface in light/dark and narrow/wide.
 */
import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";

interface PostedMessage {
  type: string;
  requestId?: string;
  source?: string;
  view?: string | null;
  theme?: string;
}

async function openGallery(page: Page, theme: "light" | "dark") {
  await page.goto(`/gallery?theme=${theme}`);
  await page.waitForSelector("body[data-gallery-ready='true']");
}

function rgbParts(value: string): number[] {
  return value
    .match(/[\d.]+/g)!
    .slice(0, 3)
    .map((n) => Number(n));
}

function isDark(value: string): boolean {
  const [r, g, b] = rgbParts(value);
  return (r * 299 + g * 587 + b * 114) / 1000 < 128;
}

test.describe("Surface consistency button contract @smoke", () => {
  for (const theme of ["light", "dark"] as const) {
    test(`shared primary, danger and dialog action styles (${theme})`, async ({
      page,
    }) => {
      await openGallery(page, theme);
      const styles = await page.evaluate(() => {
        const section = (name: string) =>
          document.querySelector(`[data-gallery-section="${name}"]`)!;
        const read = (el: Element) => {
          const s = getComputedStyle(el);
          const icon = el.querySelector(".ui-icon");
          return {
            className: el.className,
            bg: s.backgroundColor,
            fg: s.color,
            border: s.borderTopColor,
            weight: Number(s.fontWeight),
            iconColor: icon ? getComputedStyle(icon).color : null,
            labels: el.querySelectorAll(".ui-button-label").length,
          };
        };
        const buttons = section("Buttons");
        const primary = buttons.querySelector(".ui-button-primary")!;
        const primaryWithIcon = buttons.querySelector(
          ".ui-button-primary:has(.ui-icon)",
        )!;
        const danger = buttons.querySelector(
          ".ui-button-danger:not(.ui-button-danger-solid)",
        )!;
        const solid = buttons.querySelector(".ui-button-danger-solid")!;
        const reactDialogs = section("Dialog (React)");
        const dialogPrimary = reactDialogs.querySelector(".ui-button-primary")!;
        const dialogDanger = reactDialogs.querySelector(
          ".ui-button-danger:not(.ui-button-danger-solid)",
        )!;
        const dialogConfirm = reactDialogs.querySelector(
          ".ui-button-danger-solid",
        )!;
        const domDialogs = section("DialogSystem");
        const domPrimary = domDialogs.querySelector(".ui-button-primary")!;
        const domConfirm = domDialogs.querySelector(".ui-button-danger-solid")!;
        return {
          primary: read(primary),
          primaryWithIcon: read(primaryWithIcon),
          danger: read(danger),
          solid: read(solid),
          dialogPrimary: read(dialogPrimary),
          dialogDanger: read(dialogDanger),
          dialogConfirm: read(dialogConfirm),
          domPrimary: read(domPrimary),
          domConfirm: read(domConfirm),
        };
      });

      expect(styles.primary.weight).toBeGreaterThanOrEqual(600);
      expect(isDark(styles.primary.fg)).toBe(false);
      expect(isDark(styles.primary.bg)).toBe(true);
      expect(styles.primaryWithIcon.iconColor).toBe(styles.primaryWithIcon.fg);
      expect(styles.danger.bg).not.toBe("rgba(0, 0, 0, 0)");
      expect(styles.danger.border).not.toBe("rgba(0, 0, 0, 0)");
      expect(styles.danger.iconColor).toBe(styles.danger.fg);
      expect(styles.danger.bg).not.toBe(styles.danger.fg);
      expect(rgbParts(styles.danger.fg)[0]).toBeGreaterThan(
        Math.max(rgbParts(styles.danger.fg)[1], rgbParts(styles.danger.fg)[2]),
      );
      expect(styles.solid.bg).not.toBe(styles.danger.bg);
      expect(styles.solid.iconColor).toBe(styles.solid.fg);
      expect(styles.dialogPrimary.className).toContain("ui-button-primary");
      expect(styles.dialogPrimary.weight).toBeGreaterThanOrEqual(600);
      expect(styles.dialogPrimary.labels).toBeGreaterThan(0);
      expect(styles.dialogPrimary.bg).toBe(styles.primary.bg);
      expect(styles.dialogDanger.bg).toBe(styles.danger.bg);
      expect(styles.dialogConfirm.iconColor).toBe(styles.dialogConfirm.fg);
      expect(styles.domPrimary.className).toContain("ui-button-primary");
      expect(styles.domPrimary.bg).toBe(styles.primary.bg);
      expect(styles.domConfirm.iconColor).toBe(styles.domConfirm.fg);
    });
  }
});

const CAPTURE = process.env.FLOW_ACCEPTANCE_CAPTURE === "1";

async function nextMessage(page: Page, type: string): Promise<PostedMessage> {
  const handle = await page.waitForFunction(
    (wanted) =>
      (window as unknown as { __posted: PostedMessage[] }).__posted?.find(
        (m) => m.type === wanted,
      ),
    type,
  );
  const message = (await handle.jsonValue()) as PostedMessage;
  if (message.requestId) {
    await page.evaluate((requestId) => {
      const posted = (window as unknown as { __posted: PostedMessage[] })
        .__posted;
      const index = posted.findIndex((m) => m.requestId === requestId);
      if (index >= 0) posted.splice(index, 1);
    }, message.requestId);
  }
  return message;
}

async function setTheme(page: Page, theme: "light" | "dark") {
  await page.evaluate((t) => {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { type: "flow.themeUpdate", theme: t, preset: "flow" },
      }),
    );
  }, theme);
  await page.waitForTimeout(120);
}

function ofkSvg(theme: "light" | "dark"): string {
  const fill = theme === "dark" ? "#24324f" : "#e8efff";
  const stroke = theme === "dark" ? "#8fb4ff" : "#3555c9";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 260" width="520" height="260"><rect x="20" y="30" width="170" height="70" rx="8" fill="${fill}" stroke="${stroke}"/><text x="105" y="70" text-anchor="middle" font-family="Inter, sans-serif" font-size="14" fill="${theme === "dark" ? "#e6e1d8" : "#1a1917"}">Website Redesign</text><rect x="330" y="160" width="170" height="70" rx="8" fill="${fill}" stroke="${stroke}"/><text x="415" y="200" text-anchor="middle" font-family="Inter, sans-serif" font-size="14" fill="${theme === "dark" ? "#e6e1d8" : "#1a1917"}">Launch</text><path d="M190 65 H260 V195 H330" fill="none" stroke="${stroke}" stroke-width="2"/></svg>`;
}

async function answerOfk(page: Page, theme: "light" | "dark") {
  for (let i = 0; i < 3; i++) {
    const pending = await page.evaluate(
      () =>
        (window as unknown as { __posted?: PostedMessage[] }).__posted?.filter(
          (m) => m.type === "ofkRender",
        ).length ?? 0,
    );
    if (pending === 0) break;
    for (let j = 0; j < pending; j++) {
      const request = await nextMessage(page, "ofkRender");
      expect(request.source).toContain("a -> b");
      await page.evaluate(
        ({ requestId, svg }) => {
          window.dispatchEvent(
            new MessageEvent("message", {
              data: {
                type: "ofkRendered",
                requestId,
                result: {
                  svg,
                  family: "flowchart",
                  views: ["Main", "Alt"],
                  view: "Main",
                  problems: [
                    {
                      line: 2,
                      col: 1,
                      severity: "warning",
                      code: "W101",
                      message: "Example warning for the preview",
                    },
                  ],
                },
              },
            }),
          );
        },
        { requestId: request.requestId ?? "", svg: ofkSvg(theme) },
      );
    }
    await page.waitForTimeout(60);
  }
  await expect(page.locator(".cli-diagram-preview svg")).toBeVisible();
}

test.describe("Surface consistency evidence capture", () => {
  test("captures light/dark narrow/wide screenshots when requested", async ({
    page,
  }) => {
    test.skip(
      !CAPTURE,
      "set FLOW_ACCEPTANCE_CAPTURE=1 to refresh harness screenshots",
    );
    const outDir = path.resolve(
      __dirname,
      "../../../specs/260-surface-consistency/evidence",
    );
    fs.mkdirSync(outDir, { recursive: true });
    const shot = async (name: string) => {
      await page.waitForTimeout(120);
      await page.screenshot({
        path: path.join(outDir, `${name}.png`),
        animations: "disabled",
      });
    };

    // Mermaid file viewer (shared preview-first CLI shell).
    for (const theme of ["light", "dark"] as const) {
      for (const [size, width] of [
        ["wide", 1000],
        ["narrow", 520],
      ] as const) {
        await page.setViewportSize({ width, height: 700 });
        await page.goto("/cli-diagram-panel.html#mermaid");
        await expect(
          page.locator(".cli-diagram-preview svg.cli-diagram-svg"),
        ).toBeVisible();
        if (theme === "dark") await setTheme(page, "dark");
        await shot(`mermaid-viewer-${theme}-${size}`);
      }
    }

    // OpenFlowKit file viewer on the same shell.
    for (const theme of ["light", "dark"] as const) {
      for (const [size, width] of [
        ["wide", 1000],
        ["narrow", 520],
      ] as const) {
        await page.setViewportSize({ width, height: 700 });
        await page.goto("/ofk-file-editor.html");
        if (theme === "dark") {
          await setTheme(page, "dark");
          await answerOfk(page, "dark");
        } else {
          await answerOfk(page, "light");
        }
        await shot(`ofk-viewer-${theme}-${size}`);
      }
    }

    // Diagram viewer Apply to note (Edit source mode).
    for (const theme of ["light", "dark"] as const) {
      for (const [size, width] of [
        ["wide", 1000],
        ["narrow", 700],
      ] as const) {
        await page.setViewportSize({ width, height: 700 });
        await page.goto("/diagram-viewer.html");
        await page.waitForSelector(".diagram-viewer-canvas svg");
        if (theme === "dark") await setTheme(page, "dark");
        await page.getByRole("button", { name: "Edit source" }).click();
        await expect(
          page.getByRole("button", { name: "Apply to note" }),
        ).toBeVisible();
        await shot(`diagram-viewer-apply-${theme}-${size}`);
      }
    }

    // Component gallery: buttons and dialog actions.
    for (const theme of ["light", "dark"] as const) {
      await page.setViewportSize({ width: 1050, height: 900 });
      await openGallery(page, theme);
      await page.locator('[data-gallery-section="Buttons"]').screenshot({
        path: path.join(outDir, `buttons-gallery-${theme}.png`),
        animations: "disabled",
      });
      await page
        .locator('[data-gallery-section="DialogSystem"] .gallery-col')
        .screenshot({
          path: path.join(outDir, `dialog-actions-${theme}.png`),
          animations: "disabled",
        });
    }
  });
});
