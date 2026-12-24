/** @jest-environment jsdom */
/**
 * Tests for nested-table extraction — a port of the Python algorithm in
 * the Confluence bulk-download tool (table_converter.py / test_table_converter.py).
 *
 * GFM pipe tables cannot contain nested tables.  extractNestedTables() lifts
 * each sub-table out of its cell, replaces it with a [Table N](#table-N) link,
 * and appends it as a standalone section (heading + table) after the outer
 * table.  The full htmlToMarkdown() pipeline tests confirm the round-trip
 * from raw HTML all the way to GFM output.
 */

import {
  extractNestedTables,
  htmlToMarkdown,
  gfmAnchor,
  heuristicTableName,
  collectNestedTableSnippets,
} from "../../webview/utils/pasteHandler";

// ── helpers ──────────────────────────────────────────────────────────────────

/** Parse an HTML string into a <div> container suitable for extractNestedTables. */
function parse(html: string): HTMLDivElement {
  const div = document.createElement("div");
  div.innerHTML = html;
  return div;
}

// ── extractNestedTables unit tests ───────────────────────────────────────────

describe("extractNestedTables", () => {
  it("returns false and leaves a plain table untouched", () => {
    const root = parse(`
      <table>
        <tr><th>A</th><th>B</th></tr>
        <tr><td>1</td><td>2</td></tr>
      </table>
    `);
    const changed = extractNestedTables(root);
    expect(changed).toBe(false);
    expect(root.querySelectorAll("table")).toHaveLength(1);
    expect(root.querySelector("a")).toBeNull();
  });

  it("returns true and extracts a single nested table", () => {
    const root = parse(`
      <table id="outer">
        <tr><th>Region</th><th>Details</th></tr>
        <tr>
          <td>North</td>
          <td>
            <table id="inner">
              <tr><th>Quarter</th><th>Revenue</th></tr>
              <tr><td>Q1</td><td>100</td></tr>
            </table>
          </td>
        </tr>
      </table>
    `);
    const changed = extractNestedTables(root);
    expect(changed).toBe(true);

    // Inner table replaced by a link
    const link = root.querySelector("#outer a");
    expect(link).not.toBeNull();
    expect(link?.getAttribute("href")).toBe("#table-1");
    expect(link?.textContent).toBe("Table 1");

    // Inner table moved outside outer table
    const children = Array.from(root.children);
    const outerIdx = children.findIndex((el) => el.id === "outer");
    const innerIdx = children.findIndex((el) => el.id === "inner");
    expect(outerIdx).toBeGreaterThanOrEqual(0);
    expect(innerIdx).toBeGreaterThan(outerIdx);

    // A heading precedes the extracted table
    const heading = root.querySelector("h3");
    expect(heading?.textContent).toBe("Table 1");

    // Outer table no longer contains any <table>
    const outerTable = root.querySelector("#outer");
    expect(outerTable?.querySelector("table")).toBeNull();
  });

  it("chains sibling nested tables from the same outer table in document order", () => {
    const root = parse(`
      <table id="outer">
        <tr>
          <td><table id="left"><tr><td>Left</td></tr></table></td>
          <td><table id="right"><tr><td>Right</td></tr></table></td>
        </tr>
      </table>
    `);
    extractNestedTables(root);

    const children = Array.from(root.children);
    const outerIdx = children.findIndex((el) => el.id === "outer");
    const leftIdx = children.findIndex((el) => el.id === "left");
    const rightIdx = children.findIndex((el) => el.id === "right");

    // Both extracted, in document order, after the outer table
    expect(outerIdx).toBeGreaterThanOrEqual(0);
    expect(leftIdx).toBeGreaterThan(outerIdx);
    expect(rightIdx).toBeGreaterThan(leftIdx);

    // Links use sequential numbers
    const links = root.querySelectorAll("#outer a");
    expect(links[0]?.getAttribute("href")).toBe("#table-1");
    expect(links[1]?.getAttribute("href")).toBe("#table-2");
  });

  it("chains three levels of nesting with increasing heading depth", () => {
    // outermost → h3, depth-2 → h4
    const root = parse(`
      <table id="t1">
        <tr>
          <td>
            <table id="t2">
              <tr>
                <td>
                  <table id="t3"><tr><td>Deepest</td></tr></table>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    `);
    extractNestedTables(root);

    const h3 = root.querySelector("h3");
    const h4 = root.querySelector("h4");
    expect(h3?.textContent).toBe("Table 1");
    expect(h4?.textContent).toBe("Table 2");

    // t1 no longer contains any nested table
    expect(root.querySelector("#t1 table")).toBeNull();

    // "Deepest" text is preserved
    expect(root.textContent).toContain("Deepest");
  });

  it("caps heading level at h6 for very deep nesting", () => {
    // Build 5 levels of nesting (depth 1–5) → heading levels 3,4,5,6,6
    let innerHtml = '<table id="deepest"><tr><td>bottom</td></tr></table>';
    for (let i = 0; i < 4; i++) {
      innerHtml = `<table><tr><td>${innerHtml}</td></tr></table>`;
    }
    const root = parse(
      `<table id="root"><tr><td>${innerHtml}</td></tr></table>`,
    );
    extractNestedTables(root);

    const headings = Array.from(root.querySelectorAll("h3,h4,h5,h6"));
    // No heading should exceed h6
    for (const h of headings) {
      expect(parseInt(h.tagName[1])).toBeLessThanOrEqual(6);
    }
    // At least one heading should be h6 (the deeply nested ones)
    expect(headings.some((h) => h.tagName === "H6")).toBe(true);
  });
});

// ── htmlToMarkdown integration tests ─────────────────────────────────────────

describe("htmlToMarkdown — nested table extraction", () => {
  it("produces a link in the outer table and a standalone section for a simple nested table", () => {
    const html = `
      <table>
        <tr><th>Region</th><th>Details</th></tr>
        <tr>
          <td>North</td>
          <td>
            <table>
              <tr><th>Quarter</th><th>Revenue</th></tr>
              <tr><td>Q1</td><td>100</td></tr>
            </table>
          </td>
        </tr>
      </table>
    `;
    const md = htmlToMarkdown(html);

    // Outer table row contains the link
    expect(md).toContain("[Table 1](#table-1)");
    // Section heading for the extracted table
    expect(md).toContain("### Table 1");
    // Inner table content preserved
    expect(md).toContain("Quarter");
    expect(md).toContain("Revenue");
    expect(md).toContain("Q1");
    expect(md).toContain("100");
    // No raw <table> tags leaked into the markdown
    expect(md).not.toContain("<table");
    expect(md).not.toContain("<tr");

    // Section appears AFTER the outer table in the document
    const outerIdx = md.indexOf("Region");
    const headingIdx = md.indexOf("### Table 1");
    expect(headingIdx).toBeGreaterThan(outerIdx);
  });

  it("extracts sibling nested tables with distinct numbers and correct order", () => {
    // Outer table has headers so Turndown converts it to a GFM pipe table.
    const html = `
      <table>
        <tr><th>Col A</th><th>Col B</th></tr>
        <tr>
          <td><table><tr><th>Left Header</th></tr><tr><td>L1</td></tr></table></td>
          <td><table><tr><th>Right Header</th></tr><tr><td>R1</td></tr></table></td>
        </tr>
      </table>
    `;
    const md = htmlToMarkdown(html);

    expect(md).toContain("[Table 1](#table-1)");
    expect(md).toContain("[Table 2](#table-2)");
    expect(md).toContain("Left Header");
    expect(md).toContain("Right Header");

    expect(md.indexOf("### Table 1")).toBeLessThan(md.indexOf("### Table 2"));
  });

  it("handles three levels of nesting with correctly sequenced links", () => {
    // Each table has at least one <th> row so Turndown converts all to GFM.
    const html = `
      <table>
        <tr><th>Outer Col</th></tr>
        <tr>
          <td>
            <table>
              <tr><th>Mid Col</th></tr>
              <tr>
                <td>
                  <table>
                    <tr><th>Inner</th></tr>
                    <tr><td>Deepest value</td></tr>
                  </table>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    `;
    const md = htmlToMarkdown(html);

    expect(md).toContain("[Table 1](#table-1)");
    expect(md).toContain("[Table 2](#table-2)");
    expect(md).toContain("Deepest value");
    expect(md).not.toContain("<table");

    // Sections in ascending order
    expect(md.indexOf("### Table 1")).toBeLessThan(md.indexOf("#### Table 2"));
  });

  it("leaves a plain (non-nested) table unchanged", () => {
    const html = `
      <table>
        <tr><th>Alpha</th><th>Beta</th></tr>
        <tr><td>1</td><td>2</td></tr>
      </table>
    `;
    const md = htmlToMarkdown(html);

    expect(md).toContain("Alpha");
    expect(md).toContain("Beta");
    // No "Table 1" label injected
    expect(md).not.toContain("Table 1");
    expect(md).not.toContain("<table");
  });
});

// ── gfmAnchor ─────────────────────────────────────────────────────────────────

describe("gfmAnchor", () => {
  it("lowercases and replaces spaces with hyphens", () => {
    expect(gfmAnchor("Quarterly Revenue")).toBe("quarterly-revenue");
  });

  it("strips non-word characters except hyphens", () => {
    expect(gfmAnchor("Q1 (Table 1)")).toBe("q1-table-1");
  });

  it("keeps one hyphen per space like GitHub (no collapsing)", () => {
    expect(gfmAnchor("a  b")).toBe("a--b");
    expect(gfmAnchor("Webview ↔ host")).toBe("webview--host");
  });

  it("keeps leading/trailing spaces as hyphens like GitHub", () => {
    expect(gfmAnchor(" hello ")).toBe("-hello-");
  });
});

// ── heuristicTableName ────────────────────────────────────────────────────────

describe("heuristicTableName", () => {
  it("returns column names joined with ' / ' for a full <th> header row", () => {
    const div = document.createElement("div");
    div.innerHTML = `<table>
      <tr><th>Name</th><th>Value</th></tr>
      <tr><td>A</td><td>1</td></tr>
    </table>`;
    expect(heuristicTableName(div.querySelector("table")!)).toBe(
      "Name / Value",
    );
  });

  it("returns the first cell text for a <td>-only row", () => {
    const div = document.createElement("div");
    div.innerHTML = `<table>
      <tr><td>Alice</td><td>30</td></tr>
    </table>`;
    expect(heuristicTableName(div.querySelector("table")!)).toBe("Alice");
  });

  it("returns null for an empty table", () => {
    const div = document.createElement("div");
    div.innerHTML = `<table></table>`;
    expect(heuristicTableName(div.querySelector("table")!)).toBeNull();
  });
});

// ── collectNestedTableSnippets ────────────────────────────────────────────────

describe("collectNestedTableSnippets", () => {
  it("returns outerHTML of each nested table", () => {
    const html = `
      <table id="outer">
        <tr><td>
          <table id="inner"><tr><th>X</th></tr></table>
        </td></tr>
      </table>
    `;
    const snippets = collectNestedTableSnippets(html);
    expect(snippets).toHaveLength(1);
    expect(snippets[0]).toContain("<th>X</th>");
  });

  it("returns empty array for HTML with no nested tables", () => {
    const html = `<table><tr><td>flat</td></tr></table>`;
    expect(collectNestedTableSnippets(html)).toHaveLength(0);
  });

  it("does not mutate the HTML string", () => {
    const html = `
      <table><tr><td><table><tr><td>a</td></tr></table></td></tr></table>
    `;
    collectNestedTableSnippets(html);
    // The original HTML string is unchanged (function works on a temp DOM)
    expect(html).toContain("<table><tr><td>a</td></tr></table>");
  });
});

// ── extractNestedTables with pre-resolved names ────────────────────────────────

describe("extractNestedTables — named tables", () => {
  it("uses the provided name in the heading and link when a name is given", () => {
    const root = parse(`
      <table id="outer">
        <tr><td>
          <table id="inner"><tr><th>Q</th><th>Rev</th></tr></table>
        </td></tr>
      </table>
    `);
    extractNestedTables(root, ["Quarterly Revenue"]);

    const heading = root.querySelector("h3");
    // Heading text includes the name + table number
    expect(heading?.textContent).toBe("Quarterly Revenue (Table 1)");

    const link = root.querySelector("#outer a");
    expect(link?.textContent).toBe("Quarterly Revenue (Table 1)");
    // href is the GFM slug of the heading text
    expect(link?.getAttribute("href")).toBe(
      "#" + gfmAnchor("Quarterly Revenue (Table 1)"),
    );
  });

  it("falls back to plain 'Table N' when the provided name is null", () => {
    const root = parse(`
      <table id="outer">
        <tr><td>
          <table id="inner"><tr><td>data</td></tr></table>
        </td></tr>
      </table>
    `);
    extractNestedTables(root, [null]);

    const heading = root.querySelector("h3");
    expect(heading?.textContent).toBe("Table 1");
    const link = root.querySelector("#outer a");
    expect(link?.getAttribute("href")).toBe("#table-1");
  });

  it("uses names selectively — named and unnamed in the same call", () => {
    const root = parse(`
      <table id="outer">
        <tr>
          <td><table id="left"><tr><th>LH</th></tr></table></td>
          <td><table id="right"><tr><th>RH</th></tr></table></td>
        </tr>
      </table>
    `);
    extractNestedTables(root, ["Left Data", null]);

    const links = Array.from(root.querySelectorAll("#outer a"));
    expect(links[0]?.textContent).toBe("Left Data (Table 1)");
    expect(links[1]?.textContent).toBe("Table 2");
    expect(links[1]?.getAttribute("href")).toBe("#table-2");
  });
});

// ── htmlToMarkdown — extractNestedTables:false ─────────────────────────────────

describe("htmlToMarkdown — extractNestedTables disabled", () => {
  it("skips extraction and passes nested tables to Turndown as-is", () => {
    // Regression: when the setting is off, nested tables must NOT be extracted.
    const html = `
      <table>
        <tr><td>outer cell <table><tr><td>inner</td></tr></table></td></tr>
      </table>
    `;
    const md = htmlToMarkdown(html, { extractNestedTables: false });
    // No "Table 1" heading should appear
    expect(md).not.toContain("### Table 1");
    // "inner" text should still be present (Turndown handles it however it can)
    expect(md).toContain("inner");
  });

  it("still converts non-nested HTML correctly when extraction is off", () => {
    const html = `<h2>Hello</h2><p>World</p>`;
    const md = htmlToMarkdown(html, { extractNestedTables: false });
    expect(md).toContain("## Hello");
    expect(md).toContain("World");
  });
});
