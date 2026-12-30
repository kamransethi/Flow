/**
 * Spec 258: GitHub alerts keep their tint and hue border inside the Page-view
 * page lines, on or off, light or dark, narrow or wide.
 */
import * as fs from "fs";
import * as path from "path";
import { test, expect, type Page } from "@playwright/test";

interface API {
  isReady(): boolean;
  setMarkdown(md: string): void;
  setTheme(theme: "light" | "dark"): void;
  setPageView(active: boolean): void;
}

type W = Window & { reviewAPI?: API };

const TYPES = ["NOTE", "WARNING", "CAUTION"] as const;
const FIXTURE = [
  "# Release checklist",
  "",
  "Intro paragraph before the callouts.",
  "",
  "> [!NOTE]",
  "> Keep the launch checklist in the Team Handbook.",
  "",
  "> [!WARNING]",
  "> Review the Launch Checklist before publishing.",
  "",
  "> [!CAUTION]",
  "> Do not publish without sign-off.",
  "",
  "Closing paragraph after the callouts.",
  "",
].join("\n");

async function open(page: Page): Promise<void> {
  await page.goto("/review-comments.html");
  await page.waitForFunction(
    () => (window as W).reviewAPI?.isReady() === true,
    undefined,
    { timeout: 10_000 },
  );
  await page.evaluate((md) => {
    (window as W).reviewAPI?.setTheme("light");
    (window as W).reviewAPI?.setPageView(true);
    (window as W).reviewAPI?.setMarkdown(md);
  }, FIXTURE);
}

interface AlertMetrics {
  type: string;
  bg: string;
  expectedBg: string;
  borderLeftWidth: string;
  borderLeftColor: string;
  expectedHue: string;
  cardLeft: number;
  cardRight: number;
  contentLeft: number;
  contentRight: number;
  outerBorderLeftWidth: string;
  outerPaddingLeft: number;
}

function measure(page: Page): Promise<AlertMetrics[]> {
  return page.evaluate(
    (types) => {
      const paragraph = document.querySelector<HTMLElement>(
        ".markdown-editor > p",
      )!;
      const p = getComputedStyle(paragraph);
      const paraRect = paragraph.getBoundingClientRect();
      const contentLeft =
        paraRect.left +
        parseFloat(p.borderLeftWidth) +
        parseFloat(p.paddingLeft);
      const contentRight =
        paraRect.right -
        parseFloat(p.borderRightWidth) -
        parseFloat(p.paddingRight);
      const probe = document.createElement("div");
      document.body.appendChild(probe);
      return types.map((type) => {
        const outer = document.querySelector<HTMLElement>(
          `.github-alert-${type.toLowerCase()}`,
        )!;
        const card = outer.querySelector<HTMLElement>(".github-alert-card")!;
        const c = getComputedStyle(card);
        const o = getComputedStyle(outer);
        probe.style.backgroundColor = `var(--alert-${type.toLowerCase()}-bg)`;
        const expectedBg = getComputedStyle(probe).backgroundColor;
        probe.style.backgroundColor = "";
        probe.style.color = `var(--alert-${type.toLowerCase()})`;
        const expectedHue = getComputedStyle(probe).color;
        probe.style.color = "";
        const rect = card.getBoundingClientRect();
        return {
          type,
          bg: c.backgroundColor,
          expectedBg,
          borderLeftWidth: c.borderLeftWidth,
          borderLeftColor: c.borderLeftColor,
          expectedHue,
          cardLeft: rect.left,
          cardRight: rect.right,
          contentLeft,
          contentRight,
          outerBorderLeftWidth: o.borderLeftWidth,
          outerPaddingLeft: parseFloat(o.paddingLeft),
        };
      });
    },
    [...TYPES],
  );
}

function assertAlerts(
  metrics: AlertMetrics[],
  { pageView, theme }: { pageView: boolean; theme: "light" | "dark" },
): void {
  expect(metrics).toHaveLength(TYPES.length);
  for (const m of metrics) {
    const label = `${m.type} pageView=${pageView} theme=${theme}`;
    expect(m.bg, `${label} fill`).toBe(m.expectedBg);
    expect(m.bg, `${label} fill not transparent`).not.toBe("rgba(0, 0, 0, 0)");
    expect(m.borderLeftWidth, `${label} hue border width`).toBe("3px");
    expect(m.borderLeftColor, `${label} hue border color`).toBe(m.expectedHue);
    expect(m.cardLeft, `${label} left containment`).toBeGreaterThanOrEqual(
      m.contentLeft - 1.5,
    );
    expect(m.cardRight, `${label} right containment`).toBeLessThanOrEqual(
      m.contentRight + 1.5,
    );
    if (pageView) {
      expect(m.outerBorderLeftWidth, `${label} page line`).toBe("1px");
      expect(m.outerPaddingLeft, `${label} page padding`).toBeGreaterThan(0);
    }
  }
}

test.describe("Page-view alerts", () => {
  test("alerts keep fill, hue border and page containment in every state", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 960, height: 800 });
    await open(page);
    await expect(page.locator(".github-alert-card")).toHaveCount(3);
    expect(await page.locator("body").getAttribute("class")).toContain(
      "page-view-active",
    );

    for (const theme of ["light", "dark"] as const) {
      for (const width of [700, 1280]) {
        for (const pageView of [true, false]) {
          await page.setViewportSize({ width, height: 800 });
          await page.evaluate(
            ({ t, pv }) => {
              (window as W).reviewAPI?.setTheme(t);
              (window as W).reviewAPI?.setPageView(pv);
            },
            { t: theme, pv: pageView },
          );
          await page.waitForTimeout(60);
          const active = await page
            .locator("body")
            .evaluate((el) => el.classList.contains("page-view-active"));
          expect(active, `body page-view-active at ${width} ${theme}`).toBe(
            pageView,
          );
          const m = await measure(page);
          assertAlerts(m, { pageView, theme });
        }
      }
    }
  });

  test("captures spec 258 alert evidence when requested", async ({ page }) => {
    test.skip(
      process.env.FLOW_ACCEPTANCE_CAPTURE !== "1",
      "set FLOW_ACCEPTANCE_CAPTURE=1 to refresh evidence screenshots",
    );
    const outDir = path.resolve(
      __dirname,
      "../../../specs/258-page-alert-fill-fix/evidence",
    );
    fs.mkdirSync(outDir, { recursive: true });
    await page.setViewportSize({ width: 1000, height: 900 });
    await open(page);
    const editor = page.locator("#editor .markdown-editor");
    for (const theme of ["light", "dark"] as const) {
      for (const width of [700, 1280]) {
        for (const pageView of [true, false]) {
          await page.setViewportSize({ width, height: 900 });
          await page.evaluate(
            ({ t, pv }) => {
              (window as W).reviewAPI?.setTheme(t);
              (window as W).reviewAPI?.setPageView(pv);
            },
            { t: theme, pv: pageView },
          );
          await page.waitForTimeout(80);
          await editor.screenshot({
            path: path.join(
              outDir,
              `alerts-${pageView ? "pageview-on" : "pageview-off"}-${width}-${theme}.png`,
            ),
          });
        }
      }
    }
  });
});
