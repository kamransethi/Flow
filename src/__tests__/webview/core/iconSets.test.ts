/**
 * Spec 121 C3 — webview icon service: cached + de-duplicated asset loads,
 * retry after failure, and renderIcon for every id shape.
 */
import {
  getLoadedIconSet,
  loadIconIndex,
  loadIconSet,
  renderIcon,
  resetIconSetsForTests,
} from "../../../webview/core/iconSets";
import {
  FIXTURE_INDEX,
  ICON_BASE,
  flushPromises,
  installIconFetchMock,
  type FetchMock,
} from "../../helpers/iconFixtures";

let mock: FetchMock;

beforeEach(() => {
  resetIconSetsForTests();
  mock = installIconFetchMock();
});

describe("loadIconIndex", () => {
  it("fetches index.json from the injected base URI", async () => {
    const index = await loadIconIndex();
    expect(index.icons).toHaveLength(FIXTURE_INDEX.icons.length);
    expect(mock.urls).toEqual([`${ICON_BASE}/index.json`]);
  });

  it("de-duplicates concurrent requests and caches the result", async () => {
    const [a, b] = await Promise.all([loadIconIndex(), loadIconIndex()]);
    const c = await loadIconIndex();
    expect(a).toBe(b);
    expect(c).toBe(a);
    expect(mock.fn).toHaveBeenCalledTimes(1);
  });

  it("retries after a failed load instead of caching the failure", async () => {
    mock.fail("index.json");
    await expect(loadIconIndex()).rejects.toThrow();
    mock.succeed("index.json");
    await expect(loadIconIndex()).resolves.toBeDefined();
    expect(mock.fn).toHaveBeenCalledTimes(2);
  });

  it("rejects when the host did not inject a base URI", async () => {
    delete window.flowIconAssetsBaseUri;
    await expect(loadIconIndex()).rejects.toThrow(/unavailable/i);
    expect(mock.fn).not.toHaveBeenCalled();
  });

  it("rejects a malformed index", async () => {
    mock.fn.mockImplementationOnce(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ version: 1 }),
    }));
    await expect(loadIconIndex()).rejects.toThrow();
  });
});

describe("loadIconSet", () => {
  it("fetches <set>.json once and exposes it synchronously afterwards", async () => {
    expect(getLoadedIconSet("ph")).toBeUndefined();
    await Promise.all([loadIconSet("ph"), loadIconSet("ph")]);
    expect(mock.urls).toEqual([`${ICON_BASE}/ph.json`]);
    expect(getLoadedIconSet("ph")?.icons.rocket).toBeDefined();
  });

  it("retries a set after failure", async () => {
    mock.fail("fa6-solid.json");
    await expect(loadIconSet("fa6-solid")).rejects.toThrow();
    mock.succeed("fa6-solid.json");
    await expect(loadIconSet("fa6-solid")).resolves.toBeDefined();
  });
});

describe("renderIcon", () => {
  it("renders a codicon as <i class='codicon codicon-NAME'> without fetching", () => {
    const el = renderIcon("check", "extra");
    expect(el.tagName).toBe("I");
    expect(el.className).toBe("codicon codicon-check extra");
    expect(mock.fn).not.toHaveBeenCalled();
  });

  it("renders one-letter codicons", () => {
    expect(renderIcon("x").className).toBe("codicon codicon-x");
  });

  it("renders an SVG set icon as a placeholder that fills in when the set loads", async () => {
    const el = renderIcon("fa6-solid:house", "glyph");
    expect(el.classList.contains("icon-svg")).toBe(true);
    expect(el.classList.contains("glyph")).toBe(true);
    expect(el.querySelector("svg")).toBeNull();
    await flushPromises();
    const svg = el.querySelector("svg");
    expect(svg).not.toBeNull();
    // per-icon width override wins over the set default
    expect(svg?.getAttribute("viewBox")).toBe("0 0 576 512");
    expect(svg?.getAttribute("width")).toBe("1em");
    expect(svg?.getAttribute("fill")).toBe("currentColor");
    expect(svg?.querySelector("path")).not.toBeNull();
  });

  it("fills synchronously once the set is cached, with a fresh node each time", async () => {
    await loadIconSet("ph");
    const a = renderIcon("ph:rocket-bold");
    const b = renderIcon("ph:rocket-bold");
    const svgA = a.querySelector("svg");
    expect(svgA?.getAttribute("viewBox")).toBe("0 0 256 256");
    expect(svgA).not.toBe(b.querySelector("svg"));
  });

  it("renders the missing glyph for an unparseable id", () => {
    const el = renderIcon("Not An Id");
    expect(el.classList.contains("icon-missing")).toBe(true);
    expect(el.title).toBe("Not An Id");
  });

  it("renders the missing glyph for an unknown name in a loaded set", async () => {
    const el = renderIcon("ph:does-not-exist");
    await flushPromises();
    expect(el.classList.contains("icon-missing")).toBe(true);
    expect(el.title).toBe("ph:does-not-exist");
    expect(el.querySelector("svg")).toBeNull();
  });

  it("renders the missing glyph when the set fails to load, and never throws", async () => {
    mock.fail("ph.json");
    const el = renderIcon("ph:rocket");
    await flushPromises();
    expect(el.classList.contains("icon-missing")).toBe(true);
    expect(el.title).toBe("ph:rocket");
  });
});
