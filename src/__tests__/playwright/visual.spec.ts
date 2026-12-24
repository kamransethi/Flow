import { test, expect, type Page } from "@playwright/test";
import { hasBaselines, NO_BASELINES_REASON } from "./visualBaselines";

/**
 * @visual — Stylesheet visual-regression baselines.
 *
 * These snapshots are the safety net for the utility-first CSS consolidation
 * (spec 086). They render real webview surfaces with the *real* compiled CSS
 * (copied into harness/_css/ by build-playwright-harness.js) and fail on any
 * change to rendered output. Run/update via `npm run test:visual[:update]`.
 *
 * Prerequisite: `npm run build:webview:debug && npm run build:playwright-harness`
 * (wired into the test:visual npm script).
 */

/**
 * The editor-content fixtures go through the REAL editor: visual-editor.html
 * mounts syntax-roundtrip-harness.js (production `buildEditorExtensions` +
 * load pipeline) with the production dist/webview.css, so node views (code
 * block cards, alerts, panels, task items, images, embeds, mermaid, TOC) are
 * what gets screenshotted. Split into three documents to keep each shot short.
 */

// Every test here is a screenshot comparison: skip where no baseline exists,
// unless this run is writing baselines for the platform.
test.beforeEach(() => {
  test.skip(
    !hasBaselines(__filename) &&
      !["all", "changed"].includes(test.info().config.updateSnapshots),
    NO_BASELINES_REASON,
  );
});

/** 120x60 two-colour PNG, inlined so the image loads without any I/O. */
const FIXTURE_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAA8CAIAAAAiz+n/AAAAsklEQVR4nO3RQQ3CAAAEwTriiytsIY0EE/XQB3slk6yAy9zxeT9v1+P1vV1HrgZ6t1wN9G6gQYPOy9VA7wYaNOi8XA30bqBBg87L1UDvBho06LxcDfRuoEGDzsvVQO8GGjTovFwN9G6gQf8ZdL7gQvnTFwINGnRergZ6N9CgQeflaqB3Aw0adF6uBno30KBB5+VqoHcDDRp0Xq4GejfQoEHn5WqgdwMNGnRergZ6N9A/6gSb46XDlOyFMgAAAABJRU5ErkJggg==";

const TEXT_MARKDOWN = `# Heading level 1

A paragraph with **bold**, *italic*, \`inline code\`, a [link](https://example.com), a broken [[missing-doc]] wikilink, a #hashtag, <mark>highlighted text</mark> and <span style="color: #E53935">coloured text</span>.

## Heading level 2

### Heading level 3

> A blockquote spanning the width of the editor to exercise blockquote styling.

> [!NOTE]
> Note alert body.

> [!TIP]
> Tip alert body.

> [!IMPORTANT]
> Important alert body.

> [!WARNING]
> Warning alert body.

> [!CAUTION]
> Caution alert body.

---

Paragraph after the horizontal rule.
`;

const STRUCTURE_MARKDOWN = `- Unordered item one
- Unordered item two
  - Nested item
    - Deeper nested item
- Unordered item three

1. Ordered item one
2. Ordered item two
   1. Nested ordered item
3. Ordered item three

- [ ] Task not done
- [x] Task done

| Left | Center | Right |
| :--- | :---: | ---: |
| a1 | b1 | 1.00 |
| a2 | b2 | 22.50 |

::: panels
| :check:<br>Option A<br>Ships this sprint | :warning:<br>Option B<br>Needs a security review | :rocket:<br>Option C<br>Launches behind a flag |
| --- | --- | --- |
:::
`;

const MEDIA_MARKDOWN = `## Media heading

\`\`\`toc
level: 3
\`\`\`

\`\`\`js
function greet(name) {
  return \`hello \${name}\`;
}
\`\`\`

\`\`\`
plain code block without a language
\`\`\`

![Fixture image](${FIXTURE_PNG} "Image title")

![Missing image](http://localhost:4321/does-not-exist.png)

\`\`\`mermaid
graph TD
  A[Request] --> B[Review]
\`\`\`

![[embedded-doc]]
`;

type EditorWindow = Window & {
  editorAPI?: { isReady?: () => boolean; setMarkdown: (m: string) => void };
};

async function seedEditor(
  page: Page,
  markdown: string,
  theme: "light" | "dark",
): Promise<void> {
  await page.goto("/visual-editor.html");
  await page.waitForFunction(() =>
    Boolean((window as EditorWindow).editorAPI?.isReady?.()),
  );
  await page.evaluate((t) => {
    for (const el of [document.documentElement, document.body]) {
      el.setAttribute("data-theme", t);
    }
    document.documentElement.style.colorScheme = t;
  }, theme);
  await page.evaluate((md) => {
    (window as EditorWindow).editorAPI?.setMarkdown(md);
  }, markdown);
  // Keep the pointer off the editor so hover-only chrome (code block toolbar,
  // drag handle) stays hidden.
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready);
  // Let ProseMirror and async node views finish rendering.
  await page.waitForTimeout(300);
}

const FIXTURES: Array<{
  name: string;
  markdown: string;
  ready?: (page: Page) => Promise<void>;
}> = [
  { name: "editor-content-text", markdown: TEXT_MARKDOWN },
  { name: "editor-content-structure", markdown: STRUCTURE_MARKDOWN },
  {
    name: "editor-content-media",
    markdown: MEDIA_MARKDOWN,
    ready: async (page) => {
      await page
        .locator("#editor img.markdown-image[alt='Fixture image']")
        .evaluate((img: HTMLImageElement) =>
          img.complete ? undefined : img.decode(),
        );
      // The 404 URL settles into the missing-image card (a workspace-relative
      // path would stay in its loading state: there is no host to resolve it).
      await page.locator("#editor .image-wrapper.image-missing").waitFor();
      // Select it: the card body (not its Remove button) selects the node,
      // which must show the focus ring.
      await page
        .locator("#editor .image-wrapper.image-missing .image-missing-path")
        .click({ position: { x: 4, y: 4 } });
      await page
        .locator(
          "#editor .image-wrapper.image-missing.ProseMirror-selectednode",
        )
        .waitFor();
      await page.mouse.move(0, 0);
      // No host answers the embed request, so the card stays in "loading".
      await page
        .locator('#editor .wikilink-embed-card[data-state="loading"]')
        .waitFor();
      await page.locator("#editor .mermaid-render-block svg").first().waitFor();
      // Let any pending hover RAF settle, then leave the editor so the
      // hover-only block handle is deterministically hidden for the snapshot.
      await page.mouse.move(100, 100);
      await page.waitForTimeout(50);
      await page.mouse.move(0, 0);
      await page.waitForTimeout(50);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(200);
    },
  },
];

test.describe("@visual editor content", () => {
  for (const theme of ["light", "dark"] as const) {
    for (const fixture of FIXTURES) {
      test(`${fixture.name} renders through the real editor (${theme})`, async ({
        page,
      }) => {
        await seedEditor(page, fixture.markdown, theme);
        await fixture.ready?.(page);
        const suffix = theme === "dark" ? "-dark" : "";
        await expect(page.locator("#editor")).toHaveScreenshot(
          `${fixture.name}${suffix}.png`,
          { animations: "disabled", caret: "hide" },
        );
      });
    }
  }
});

/** Node, edge, cluster and label colours, plus the categorical series. */
const MERMAID_SCHEME_MARKDOWN = [
  "flowchart LR\n  A[Request] -->|ok| B{Review}\n  B --> C((Done))\n  subgraph G [Group]\n  C\n  end",
  'pie title Pets\n  "Dogs" : 40\n  "Cats" : 30\n  "Rats" : 20\n  "Fish" : 10',
  "mindmap\n  root((Root))\n    A\n      A1\n    B\n    C",
]
  .map((diagram) => "```mermaid\n" + diagram + "\n```\n")
  .join("\n");

test.describe("@visual mermaid colour schemes", () => {
  for (const theme of ["light", "dark"] as const) {
    for (const scheme of ["default", "flow", "neutral"] as const) {
      test(`${scheme} scheme renders flat in Flow ${theme}`, async ({
        page,
      }) => {
        await page.goto("/visual-editor.html");
        await page.waitForFunction(() =>
          Boolean((window as EditorWindow).editorAPI?.isReady?.()),
        );
        await page.evaluate(
          ([t, s]) => {
            for (const el of [document.documentElement, document.body]) {
              el.setAttribute("data-theme", t);
            }
            document.documentElement.style.colorScheme = t;
            document.documentElement.dataset.mermaidColorScheme = s;
          },
          [theme, scheme],
        );
        await page.evaluate((md) => {
          (window as EditorWindow).editorAPI?.setMarkdown(md);
        }, MERMAID_SCHEME_MARKDOWN);
        await page.mouse.move(0, 0);
        await expect(
          page.locator("#editor .mermaid-render-block svg"),
        ).toHaveCount(3, { timeout: 15_000 });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(300);
        await expect(page.locator("#editor")).toHaveScreenshot(
          `mermaid-${scheme}-${theme}.png`,
          { animations: "disabled", caret: "hide" },
        );
      });
    }
  }
});

test.describe("@visual md-prose surface", () => {
  test("shared markdown surface renders with compiled CSS", async ({
    page,
  }) => {
    // Guards the .md-prose base + .md-prose-compact modifier (core/mdProse.css)
    // shared by the AI Explain panel and the wikilink hover preview, so those
    // two surfaces can never silently diverge again.
    await page.goto("/visual-md-prose.html");
    await page.waitForSelector("#md-prose-root .md-prose");
    await page.waitForTimeout(100);
    const root = page.locator("#md-prose-root");
    await expect(root).toHaveScreenshot("md-prose.png", {
      animations: "disabled",
    });
  });
});

test.describe("@visual settings panel", () => {
  test("settings chrome renders with compiled CSS", async ({ page }) => {
    await page.goto("/visual-settings.html");
    // Wait for the React settings panel to mount and populate from mock data.
    await page.waitForSelector("#settings-root *");
    await page.waitForTimeout(200);
    const root = page.locator("#settings-root");
    await expect(root).toHaveScreenshot("settings-panel.png", {
      animations: "disabled",
    });
  });

  test("a segmented control in a setting row fills its track (spec 144 presets)", async ({
    page,
  }) => {
    await page.goto("/visual-settings.html");
    await page.waitForSelector("#settings-root *");
    const track = page
      .locator(".ui-setting-row-control > .ui-segmented")
      .first();
    await expect(track).toBeVisible();
    // The control column stretches the track; the segments must share it,
    // not leave an empty tail after the last one.
    const gap = await track.evaluate((el) => {
      const items = el.querySelectorAll(".ui-segmented-item");
      const last = items[items.length - 1].getBoundingClientRect();
      const box = el.getBoundingClientRect();
      const padRight = parseFloat(getComputedStyle(el).paddingRight);
      return box.right - padRight - last.right;
    });
    expect(gap).toBeLessThanOrEqual(1);
  });
});

test.describe("@visual settings Index page semantic search (spec 165)", () => {
  test.use({ timezoneId: "UTC", locale: "en-US" });
  for (const theme of ["light", "dark"] as const) {
    for (const state of ["off", "indexing", "ready", "error"] as const) {
      test(`semantic section: ${state}, ${theme}`, async ({ page }) => {
        await page.addInitScript(
          ([s, t]) => {
            const w = window as unknown as Record<string, string>;
            w.__harnessSemantic = s;
            w.__harnessTheme = t;
          },
          [state, theme],
        );
        await page.goto("/visual-settings.html");
        await page.waitForSelector("#settings-root *");
        await page.getByRole("button", { name: /Index/ }).first().click();
        const section = page.locator("#settings-semantic-index");
        await expect(section).toBeVisible();
        await expect(section).not.toContainText("Loading status");
        await page.waitForTimeout(100);
        await expect(section).toHaveScreenshot(
          `settings-semantic-${state}-${theme}.png`,
          { animations: "disabled" },
        );
      });
    }
  }
});

/**
 * Spec 168: the OpenFlowKit card. No host in the harness, so a stub answers
 * OFK_RENDER with a fixed SVG (boxes, an arrow and labels in currentColor);
 * the baseline covers the card chrome, view picker and SVG in light and dark.
 */
const OFK_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 80" width="320" height="80">' +
  '<rect x="4" y="20" width="96" height="40" rx="6" fill="none" stroke="currentColor"/>' +
  '<text x="52" y="45" text-anchor="middle" font-size="13" fill="currentColor">api</text>' +
  '<path d="M100 40 H216" stroke="currentColor" fill="none"/>' +
  '<path d="M208 35 L216 40 L208 45" stroke="currentColor" fill="none"/>' +
  '<rect x="216" y="20" width="96" height="40" rx="6" fill="none" stroke="currentColor"/>' +
  '<text x="264" y="45" text-anchor="middle" font-size="13" fill="currentColor">db</text>' +
  "</svg>";

test.describe("@visual OpenFlowKit card (spec 168)", () => {
  for (const theme of ["light", "dark"] as const) {
    test(`ofk card renders in Flow ${theme}`, async ({ page }) => {
      await page.addInitScript((svg: string) => {
        (window as unknown as { vscode: unknown }).vscode = {
          postMessage(msg: { type: string; requestId?: string }) {
            if (msg.type !== "ofkRender") return;
            const result = {
              svg,
              family: "flowchart",
              views: ["Main", "Detail"],
              view: "Main",
              problems: [],
            };
            setTimeout(
              () =>
                window.postMessage(
                  { type: "ofkRendered", requestId: msg.requestId, result },
                  "*",
                ),
              0,
            );
          },
        };
      }, OFK_SVG);
      await seedEditor(
        page,
        '# Architecture\n\n```ofk view="Main"\napi -> db\n```\n',
        theme,
      );
      await page
        .locator("#editor .ofk-split-wrapper .ofk-render-block svg")
        .waitFor();
      await page.mouse.move(0, 0);
      await page.waitForTimeout(200);
      await expect(page.locator("#editor")).toHaveScreenshot(
        `ofk-card-${theme}.png`,
        { animations: "disabled", caret: "hide" },
      );
    });
  }
});
