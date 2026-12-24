/**
 * Skills Library panel (spec 157) — Playwright tests.
 *
 * Drives the real `src/webview/skills-panel/index.tsx` bundle the way the
 * extension host does: a `skillsSnapshot`, then `skillsDetail` and
 * `skillsOpResult` replies (flattened `{ type, ...payload }` messages).
 * The host side (catalog, installer) is covered by Jest.
 */

import { test, expect, type Page } from "@playwright/test";

const PAGE_URL = "/skills-panel.html";

const skill = (name: string, over: Record<string, unknown> = {}) => ({
  id: `best-skills/${name}`,
  sourceId: "best-skills",
  sourceLabel: "Best Skills",
  name,
  description: `${name} helps with the job its name says.`,
  category: "Development",
  rawCategory: "Development",
  lifecycle: "production",
  risk: "medium",
  audience: "Technical",
  owner: "acme",
  tags: [],
  version: "1.0.0",
  trust: "none",
  needsHarness: false,
  alwaysOn: false,
  userInvokedOnly: false,
  requiresCli: null,
  triggers: [],
  reviews: [],
  allowedTools: null,
  fileCount: 4,
  sizeBytes: 4096,
  folderUrl: `https://github.com/acme/skills/tree/main/skills/${name}`,
  ...over,
});

const SNAPSHOT = {
  status: "ready",
  message: null,
  refreshing: false,
  fetchedAt: Date.now() - 4 * 60_000,
  sources: [
    {
      id: "best-skills",
      label: "Best Skills",
      status: "ok",
      count: 5,
      repoUrl: "https://github.com/LinklyAI/best-skills",
    },
    {
      id: "other",
      label: "example/skills",
      status: "no-access",
      count: 0,
      repoUrl: "https://github.com/example/skills",
    },
  ],
  skills: [
    skill("jira"),
    skill("confluence-fetch"),
    skill("generate-test-plan", {
      category: "Content Creation",
      rawCategory: "Documentation",
      lifecycle: "experimental",
      tags: ["certified", "test-plan"],
      version: null,
      trust: "reviewed",
      needsHarness: true,
      folderUrl:
        "https://github.com/acme/skills/tree/main/skills/generate-test-plan",
      triggers: ["/generate-test-plan"],
    }),
    skill("integrate-confluence", {
      risk: "high",
      allowedTools: "Bash(pathfinder:*)",
    }),
    skill("link-workspace-packages", {
      sourceId: "other",
      sourceLabel: "example/skills",
      category: "Uncategorized",
      rawCategory: null,
      lifecycle: null,
      risk: null,
    }),
    skill("agent-helper", {
      category: "AI Agents",
      rawCategory: "ai-agent",
      lifecycle: null,
      risk: null,
      alwaysOn: true,
      requiresCli: "some-cli",
    }),
  ],
  installed: [],
  workspaceTargets: [
    {
      uri: "file:///notes",
      name: "notes",
      skillFolder: ".opencode/skills",
      harnessPresent: false,
    },
  ],
  globalTargets: [
    { id: "opencode", label: "~/.config/opencode/skills", exists: true },
  ],
  hubUrl: "https://github.com/LinklyAI/best-skills",
  savedFilters: {
    schema: 1,
    source: "",
    lifecycle: "",
    risk: "",
    audience: "",
    installedOnly: false,
    category: "",
  },
};

async function open(
  page: Page,
  savedFilters: Record<string, unknown> = SNAPSHOT.savedFilters,
) {
  await page.goto(PAGE_URL);
  await page.waitForFunction(() =>
    (
      window as unknown as { __posted?: Array<{ type: string }> }
    ).__posted?.some((m) => m.type === "skillsReady"),
  );
  await send(page, { type: "skillsSnapshot", ...SNAPSHOT, savedFilters });
}

async function send(page: Page, msg: Record<string, unknown>) {
  await page.evaluate(
    (m) => window.dispatchEvent(new MessageEvent("message", { data: m })),
    msg,
  );
}

const posted = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { __posted: Array<Record<string, unknown>> })
        .__posted,
  );

test.describe("Skills Library panel", () => {
  test("shows categories with counts, Uncategorized last, and the cards", async ({
    page,
  }) => {
    await open(page);
    const rail = page.getByRole("navigation", {
      name: "Skills Library sections",
    });
    await expect(rail).toContainText("Development");
    await expect(rail).toContainText("Uncategorized");
    const options = await rail.getByRole("button").allInnerTexts();
    expect(options[options.length - 1]).toMatch(/Uncategorized/);
    await expect(page.getByText("jira", { exact: true })).toBeVisible();
    await expect(page.getByText(/No access to example\/skills/)).toBeVisible();
  });

  test("filters by category and by search", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: /^Content Creation,/ }).click();
    await expect(
      page.getByText("generate-test-plan", { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByText("jira", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: /^All skills,/ }).click();
    await page.getByRole("searchbox").fill("confluence");
    await expect(
      page.getByText("confluence-fetch", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("jira", { exact: true })).toHaveCount(0);
  });

  test("restores the remembered category on reopen and saves a change (spec 162)", async ({
    page,
  }) => {
    await open(page, {
      ...SNAPSHOT.savedFilters,
      category: "Content Creation",
    });
    await expect(
      page.getByText("generate-test-plan", { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByText("jira", { exact: true })).toHaveCount(0);
    await expect(page.getByText(/filters from last time/)).toBeVisible();
    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(page.getByText("jira", { exact: true })).toBeVisible();
    await expect
      .poll(async () =>
        (await posted(page)).filter((m) => m.type === "skillsSetFilters"),
      )
      .toHaveLength(1);
  });

  test("opens the detail, renders the skill and adds it to the workspace", async ({
    page,
  }) => {
    await open(page);
    await page.getByText("generate-test-plan", { exact: true }).click();
    await expect
      .poll(async () =>
        (await posted(page)).some((m) => m.type === "skillsDetailRequest"),
      )
      .toBe(true);
    await send(page, {
      type: "skillsDetail",
      skillId: "best-skills/generate-test-plan",
      body: "<!-- generated -->\n# Test Plan Generation Skill\n\nGenerate **test plans**.",
      files: [{ path: "SKILL.md", size: 4000 }],
      versions: [],
      defaultRef: "main",
    });
    await expect(
      page.getByRole("heading", { name: "Test Plan Generation Skill" }),
    ).toBeVisible();
    await expect(page.getByText(/harness folder/).first()).toBeVisible();
    await expect(page.getByText(/generated -->/)).toHaveCount(0);

    await page.getByRole("button", { name: "Add to workspace" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Add anyway" }).click();
    await expect
      .poll(async () =>
        (await posted(page)).find((m) => m.type === "skillsAdd"),
      )
      .toMatchObject({
        skillId: "best-skills/generate-test-plan",
        ref: "main",
        target: { kind: "workspace", workspaceUri: "file:///notes" },
        replace: false,
      });
  });

  test("shows always-on skills and their CLI requirement", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: /^AI Agents,/ }).click();
    const card = page.getByRole("gridcell", {
      name: /^agent-helper,.*always on, needs some-cli/,
    });
    await expect(card).toBeVisible();
    await expect(card).toContainText("Always on");
    await expect(card).toContainText("Needs some-cli");
    await card.click();
    await expect(page.getByText("Always on, for every task")).toBeVisible();
    await expect(page.getByText(/runs some-cli commands/)).toBeVisible();
  });

  test("Add source dialog shows its fields and stays open on a host error", async ({
    page,
  }) => {
    await open(page);
    await page.getByRole("button", { name: "Add source" }).click();
    const dialog = page.getByRole("dialog", { name: "Add skill source" });
    for (const label of [
      "Repository",
      "Skills folder",
      "Branch",
      "Host",
      "Save for",
    ]) {
      await expect(dialog.getByLabel(label)).toBeVisible();
    }
    const add = dialog.getByRole("button", { name: "Add source" });
    await expect(add).toBeDisabled();
    await dialog.getByLabel("Repository").fill("team/skills");
    await expect(add).toBeEnabled();
    await add.click();
    const message = (await posted(page)).find(
      (m) => m.type === "skillsAddSource",
    );
    expect(message).toMatchObject({ spec: "team/skills", scope: "workspace" });
    await send(page, {
      type: "skillsOpResult",
      requestId: message!.requestId,
      ok: false,
      message:
        "Can't find team/skills on github.com, or you don't have access.",
    });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(/Can't find team\/skills/)).toBeVisible();
  });

  test("Manage sources lists a removable source with a red Remove", async ({
    page,
  }) => {
    await page.goto(PAGE_URL);
    await send(page, {
      type: "skillsSnapshot",
      ...SNAPSHOT,
      sources: [
        ...SNAPSHOT.sources,
        {
          id: "custom:github.com/acme/agent-skills/skills",
          label: "acme/agent-skills",
          status: "ok",
          count: 2,
          repoUrl: "https://github.com/acme/agent-skills",
          host: "github.com",
          origin: "user",
          removable: true,
        },
      ],
    });
    await page.getByLabel("Source", { exact: true }).selectOption({
      label: "Manage sources…",
    });
    const remove = page
      .getByRole("dialog", { name: "Manage sources" })
      .getByRole("button", { name: "Remove" });
    await expect(remove).toBeVisible();
    const color = await remove.evaluate((el) => getComputedStyle(el).color);
    const red = await page.evaluate(() => {
      const probe = document.createElement("span");
      probe.style.color = "var(--color-danger)";
      document.body.appendChild(probe);
      const value = getComputedStyle(probe).color;
      probe.remove();
      return value;
    });
    expect(color).toBe(red);
  });

  test("follows the Flow theme the host broadcasts", async ({ page }) => {
    await open(page);
    await send(page, { type: "flow.themeUpdate", theme: "dark" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.getByText("jira", { exact: true })).toBeVisible();
  });
});
