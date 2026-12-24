/**
 * Small stand-ins for the generated `dist/icons/` assets (spec 121 C2) and a
 * fetch mock that serves them, for icon service / picker unit tests.
 */
import type { IconIndex, IconSetGlyphs } from "../../webview/core/iconSets";

export const ICON_BASE = "https://file+.vscode-resource.test/dist/icons";

export const FIXTURE_INDEX: IconIndex = {
  version: 1,
  sets: [
    {
      id: "codicon",
      label: "Codicons",
      count: 6,
      categories: ["general", "debug"],
    },
    {
      id: "ph",
      label: "Phosphor",
      count: 3,
      categories: ["finance", "objects"],
    },
    { id: "fa6-solid", label: "Font Awesome Solid", count: 2, categories: [] },
  ],
  icons: [
    ["codicon", "rocket", "launch deploy fast start", "general", 0],
    ["codicon", "add", "plus new create", "general", 0],
    ["codicon", "x", "close remove", "general", 0],
    ["codicon", "debug", "bug", "debug", 0],
    ["codicon", "debug-alt", "bug", "debug", 0],
    ["codicon", "rocket-launch-x", "", "general", 0],
    // regular | bold
    ["ph", "currency-dollar", "money cash finance", "finance", 0b001001],
    // regular | thin | light | bold | fill | duotone
    ["ph", "rocket", "launch space", "objects", 0b111111],
    // bold only
    ["ph", "bolt", "", "objects", 0b001000],
    ["fa6-solid", "house", "home", "", 0],
    ["fa6-solid", "rocket", "", "", 0],
  ],
};

const PATH = '<path d="M0 0h10v10H0z"/>';

export const FIXTURE_SETS: Record<string, IconSetGlyphs> = {
  ph: {
    width: 256,
    height: 256,
    icons: {
      "currency-dollar": { body: PATH },
      "currency-dollar-bold": { body: PATH },
      rocket: { body: PATH },
      "rocket-bold": { body: PATH },
      "rocket-thin": { body: PATH },
      "rocket-light": { body: PATH },
      "rocket-fill": { body: PATH },
      "rocket-duotone": { body: PATH },
      "bolt-bold": { body: PATH },
    },
  },
  "fa6-solid": {
    width: 512,
    height: 512,
    icons: {
      house: { body: PATH, width: 576 },
      rocket: { body: PATH },
    },
  },
};

export interface FetchMock {
  fn: jest.Mock;
  /** URLs requested so far, in order. */
  urls: string[];
  /** Make the next requests for `file` fail (until `succeed(file)`). */
  fail(file: string): void;
  succeed(file: string): void;
}

/** Installs a `fetch` mock on `globalThis` serving the fixtures above. */
export function installIconFetchMock(): FetchMock {
  const failing = new Set<string>();
  const urls: string[] = [];
  const fn = jest.fn(async (input: string) => {
    urls.push(input);
    const file = input.slice(ICON_BASE.length + 1);
    if (failing.has(file)) {
      return { ok: false, status: 404, json: async () => ({}) };
    }
    let body: unknown;
    if (file === "index.json") body = FIXTURE_INDEX;
    else body = FIXTURE_SETS[file.replace(/\.json$/, "")];
    if (body === undefined)
      return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => body };
  });
  (globalThis as unknown as { fetch: unknown }).fetch = fn;
  window.flowIconAssetsBaseUri = ICON_BASE;
  return {
    fn,
    urls,
    fail: (file) => failing.add(file),
    succeed: (file) => failing.delete(file),
  };
}

/** Flush pending promise callbacks (fetch mock → json → cache). */
export async function flushPromises(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}
