/**
 * Playwright: the ```form embed card renders the form-js Form viewer live in
 * the note, disposes it cleanly on re-render, and keeps the shared embed-card
 * toolbar (Copy form schema, Export, Open in Form editor, error branch).
 */
import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";

const SCREENSHOT_DIR = path.resolve(
  "specs/201-dmn-form-panels/acceptance/dmn-form-panels",
);

const FORM_SCHEMA = JSON.stringify(
  {
    type: "default",
    id: "Form_1",
    components: [
      {
        type: "textfield",
        key: "fullName",
        label: "Full name",
        validate: { required: true },
      },
      { type: "textfield", key: "email", label: "Email" },
      {
        type: "select",
        key: "priority",
        label: "Priority",
        values: [
          { label: "High", value: "high" },
          { label: "Normal", value: "normal" },
          { label: "Low", value: "low" },
        ],
      },
      { type: "textarea", key: "notes", label: "Notes" },
      {
        type: "button",
        key: "submit",
        label: "Submit request",
        action: "submit",
      },
    ],
  },
  null,
  2,
);

async function openEditor(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1100, height: 760 });
  await page.goto("/syntax-roundtrip.html");
  await page.waitForFunction(
    () =>
      (
        window as unknown as { editorAPI?: { isReady(): boolean } }
      ).editorAPI?.isReady() === true,
    undefined,
    { timeout: 10_000 },
  );
  await page.evaluate(() => {
    const w = window as unknown as {
      __posted: unknown[];
      vscode: { postMessage(msg: unknown): void };
    };
    w.__posted = [];
    w.vscode = { postMessage: (msg: unknown) => w.__posted.push(msg) };
  });
}

async function setMarkdown(page: Page, md: string): Promise<void> {
  await page.evaluate((content: string) => {
    (
      window as unknown as { editorAPI: { setMarkdown(md: string): void } }
    ).editorAPI.setMarkdown(content);
  }, md);
}

function posted(page: Page): Promise<Array<Record<string, unknown>>> {
  return page.evaluate(
    () =>
      (window as unknown as { __posted: Array<Record<string, unknown>> })
        .__posted,
  );
}

test.describe("Form live embed card", () => {
  test("@smoke renders the live form fields with Copy, Export and Open actions", async ({
    page,
  }) => {
    await openEditor(page);
    await setMarkdown(page, `\`\`\`form\n${FORM_SCHEMA}\n\`\`\`\n`);
    const card = page.locator(
      '.ProseMirror .ui-embed-card[data-embed-type="form"]',
    );
    await expect(card).toBeVisible();
    const live = card.locator("[data-form-live]");
    await expect(live.locator(".fjs-form")).toBeVisible({ timeout: 10_000 });
    for (const label of [
      "Full name",
      "Email",
      "Priority",
      "Notes",
      "Submit request",
    ]) {
      await expect(live).toContainText(label);
    }
    await expect(live.locator("input.fjs-input").first()).toBeVisible();
    const submit = live.locator("button.fjs-button");
    await expect(submit).toBeVisible();
    await expect(submit).toContainText("Submit request");
    const submitBox = await submit.boundingBox();
    const cardBox = await card.boundingBox();
    expect(
      submitBox && cardBox && submitBox.y < cardBox.y + cardBox.height,
    ).toBe(true);
    const submitStyle = await submit.evaluate((el) => {
      const style = getComputedStyle(el);
      return { background: style.backgroundColor, color: style.color };
    });
    expect(submitStyle.background).not.toBe("rgba(0, 0, 0, 0)");
    expect(submitStyle.background).not.toBe("rgb(255, 255, 255)");
    // Live rendering embeds no cached SVG comment.
    const md = await page.evaluate(() =>
      (
        window as unknown as { editorAPI: { getMarkdown(): string } }
      ).editorAPI.getMarkdown(),
    );
    expect(md).not.toContain("flow-preview");

    const toolbar = card.locator(".ui-embed-card-toolbar");
    await expect(toolbar).toBeHidden();
    await card.hover();
    await expect(toolbar).toBeVisible();
    await expect(toolbar.locator('[data-action="copy"]')).toHaveAttribute(
      "aria-label",
      "Copy form schema",
    );
    await expect(toolbar.locator('[data-action="open"]')).toHaveAttribute(
      "aria-label",
      "Open in Form editor",
    );
    await expect(toolbar.locator('[data-action="export"]')).toBeVisible();

    await toolbar.locator('[data-action="export"]').click();
    await page.locator('.ui-menu .ui-menu-item[data-id="save-form"]').click();
    const saved = (await posted(page)).find(
      (message) => message.type === "exportEmbedFile",
    );
    expect(saved).toMatchObject({
      format: "form",
      suggestedName: "document-form.form",
    });
    expect(JSON.parse(String(saved?.data))).toMatchObject({
      type: "default",
      components: expect.any(Array),
    });
  });

  test("re-rendering a form block disposes the previous form viewer cleanly", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await openEditor(page);
    await setMarkdown(page, `\`\`\`form\n${FORM_SCHEMA}\n\`\`\`\n`);
    const card = page.locator(
      '.ProseMirror .ui-embed-card[data-embed-type="form"]',
    );
    await expect(card.locator(".fjs-form")).toBeVisible({ timeout: 10_000 });

    const other = JSON.stringify({
      type: "default",
      id: "Form_2",
      components: [{ type: "textfield", key: "name", label: "Other" }],
    });
    await setMarkdown(page, `\`\`\`form\n${other}\n\`\`\`\n`);
    await expect(card.locator(".fjs-form")).toContainText("Other", {
      timeout: 10_000,
    });
    await expect(card).not.toContainText("Full name");
    expect(errors).toEqual([]);

    await setMarkdown(page, "Plain text only\n");
    await expect(
      page.locator('.ProseMirror .ui-embed-card[data-embed-type="form"]'),
    ).toHaveCount(0);
  });

  test("a malformed form block shows the distinct error branch", async ({
    page,
  }) => {
    await openEditor(page);
    await setMarkdown(page, "```form\n{not json\n```\n");
    const card = page.locator(
      '.ProseMirror .ui-embed-card[data-embed-type="form"]',
    );
    await expect(card).toHaveAttribute("data-state", "error");
    await expect(card.locator(".ui-inline-error")).toContainText(
      "This form could not be read",
    );
    await card.hover();
    await expect(
      card.locator(".ui-inline-error-actions button", {
        hasText: "Open editor",
      }),
    ).toBeVisible();
  });

  test("captures a fresh Form embed card screenshot when requested", async ({
    page,
  }) => {
    test.skip(
      process.env.FLOW_ACCEPTANCE_CAPTURE !== "1",
      "set FLOW_ACCEPTANCE_CAPTURE=1 to refresh harness screenshots",
    );
    await openEditor(page);
    await setMarkdown(
      page,
      `# Customer intake\n\n\`\`\`form\n${FORM_SCHEMA}\n\`\`\`\n`,
    );
    await page.addStyleTag({ content: "#status { display: none; }" });
    const block = page.locator(
      '.ProseMirror .drawing-block-wrapper[data-format="form"]',
    );
    await expect(block.locator(".fjs-form")).toBeVisible({ timeout: 10_000 });
    await expect(block.locator("button.fjs-button")).toBeVisible({
      timeout: 10_000,
    });
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    await block.screenshot({
      path: path.join(SCREENSHOT_DIR, "form-live-embed-card.png"),
      animations: "disabled",
    });
  });
});
