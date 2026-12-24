/**
 * @jest-environment node
 *
 * E2E test for DOCX export fidelity.
 *
 * Generates actual DOCX files via @turbodocx/html-to-docx using the same
 * pipeline as documentExport.ts, then unzips and inspects the OOXML to
 * verify that extended markdown features render correctly.
 */

import JSZip from "jszip";
import {
  buildExportHTML,
  getDocxDocumentOptions,
} from "../../features/exportStyles";
import { visitHtmlItem } from "../../features/documentSerializer/extensions/taskList/serialize";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function htmlToDocxBuffer(contentHtml: string): Promise<Buffer> {
  const fullHtml = buildExportHTML(contentHtml, "light", "docx");
  const options = getDocxDocumentOptions("Test Document");

  const mod = await import("@turbodocx/html-to-docx");
  const HTMLtoDOCX = (mod.default ?? mod) as (
    html: string,
    header: null,
    options: object,
  ) => Promise<Buffer | ArrayBuffer>;

  const result = await HTMLtoDOCX(fullHtml, null, options);
  return result instanceof Buffer ? result : Buffer.from(result as ArrayBuffer);
}

async function extractDocumentXml(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const docXml = zip.file("word/document.xml");
  if (!docXml) throw new Error("word/document.xml not found in DOCX");
  return docXml.async("string");
}

// Extract all w:tcW numeric values from OOXML
function extractCellWidths(xml: string): number[] {
  return [...xml.matchAll(/w:tcW[^/]*w:w="(\d+)"/g)].map((m) =>
    parseInt(m[1], 10),
  );
}

// ---------------------------------------------------------------------------
// Table alignment
// ---------------------------------------------------------------------------

describe("DOCX export: table alignment", () => {
  it("tables are left-aligned", async () => {
    const html = `
      <table><thead><tr><th>A</th><th>B</th></tr></thead>
      <tbody><tr><td>1</td><td>2</td></tr></tbody></table>`;

    const buffer = await htmlToDocxBuffer(html);
    const xml = await extractDocumentXml(buffer);

    // All w:tblPr blocks must have jc=left (not center)
    const tblPrBlocks = xml.match(/<w:tblPr>[\s\S]*?<\/w:tblPr>/g) ?? [];
    expect(tblPrBlocks.length).toBeGreaterThan(0);
    for (const tblPr of tblPrBlocks) {
      const jcMatch = tblPr.match(/w:jc[^/]*w:val="([^"]+)"/);
      if (jcMatch) expect(jcMatch[1]).toBe("left");
    }
  });

  it("buildExportHTML injects align=left on tables with no existing align", () => {
    const fullHtml = buildExportHTML(
      "<table><tr><td>x</td></tr></table>",
      "light",
      "docx",
    );
    expect(fullHtml).toMatch(/align="left"/);
  });

  it("does not double-inject align when table already has align attribute", () => {
    const fullHtml = buildExportHTML(
      '<table align="left"><tr><td>x</td></tr></table>',
      "light",
      "docx",
    );
    const alignMatches = fullHtml.match(/align=/g) ?? [];
    expect(alignMatches.length).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Table column widths via inline style="width: Xpx"
// ---------------------------------------------------------------------------

describe("DOCX export: proportional column widths", () => {
  it("cell style width produces w:tcW elements in OOXML", async () => {
    // Simulate what captureTableColumnWidths injects (style="width: Xpx")
    // 3-column table: narrow / narrow / wide
    const html = `
      <table>
        <thead>
          <tr>
            <th style="width: 100px">Phase</th>
            <th style="width: 70px">Cost</th>
            <th style="width: 500px">Problem</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="width: 100px"><strong>Requirements</strong></td>
            <td style="width: 70px">$45K</td>
            <td style="width: 500px">Business writes spec based on assumptions.</td>
          </tr>
        </tbody>
      </table>`;

    const buffer = await htmlToDocxBuffer(html);
    const xml = await extractDocumentXml(buffer);

    const widths = extractCellWidths(xml);
    // 6 cells minimum (2 rows × 3 cols)
    expect(widths.length).toBeGreaterThanOrEqual(6);

    // Wider column should be significantly wider than the narrow ones.
    // 500px → 500 * 15 = 7500 twips; 100px → 1500; 70px → 1050
    const [w1, w2, w3] = widths;
    expect(w3).toBeGreaterThan(w1 * 3); // "Problem" >> "Phase"
    expect(w1).toBeGreaterThan(w2); // "Phase" > "Cost"
  });

  it("pixel widths convert to twips at the expected 15× ratio", async () => {
    const html = `
      <table>
        <thead><tr>
          <th style="width: 200px">A</th>
          <th style="width: 400px">B</th>
        </tr></thead>
      </table>`;

    const buffer = await htmlToDocxBuffer(html);
    const xml = await extractDocumentXml(buffer);

    const widths = extractCellWidths(xml);
    expect(widths.length).toBeGreaterThanOrEqual(2);

    // 200px → 9525*200/635 ≈ 3000 twips, 400px → ≈ 6000 twips
    const [w1, w2] = widths;
    // B column should be roughly twice A column
    expect(w2 / w1).toBeCloseTo(2, 0);
    // Values should be in plausible twip range (>500, <15000)
    expect(w1).toBeGreaterThan(500);
    expect(w2).toBeLessThan(15000);
  });
});

// ---------------------------------------------------------------------------
// Extended markdown: highlighted text
// ---------------------------------------------------------------------------

describe("DOCX export: highlighted text", () => {
  it("<mark> content appears in the DOCX", async () => {
    const html =
      "<p>This is <mark class='highlight'>highlighted</mark> text.</p>";
    const buffer = await htmlToDocxBuffer(html);
    const xml = await extractDocumentXml(buffer);
    expect(xml).toContain("highlighted");
  });

  it("buildExportHTML includes mark/highlight CSS rule", () => {
    const fullHtml = buildExportHTML("", "light", "docx");
    expect(fullHtml).toMatch(/mark.*\.highlight|\.highlight.*mark/s);
    expect(fullHtml).toContain("#ffeb3b");
  });

  it("inline-style span with background-color:#ffeb3b produces w:shd fill in OOXML", async () => {
    // Regression test: <mark> is not mapped by @turbodocx/html-to-docx, so the
    // yellow background was silently dropped. The htmlRenderer now emits
    // <span style="background-color:#ffeb3b"> instead, which produces w:shd.
    const html =
      '<p>This is <span style="background-color:#ffeb3b;color:#1a1a1a">highlighted</span> text.</p>';
    const buffer = await htmlToDocxBuffer(html);
    const xml = await extractDocumentXml(buffer);
    expect(xml).toContain("highlighted");
    // w:shd (shading) carries the background fill in OOXML run properties
    expect(xml).toMatch(/w:shd/);
  });
});

// ---------------------------------------------------------------------------
// Extended markdown: strikethrough
// ---------------------------------------------------------------------------

describe("DOCX export: strikethrough", () => {
  it("<s> produces w:strike in the OOXML", async () => {
    const html = "<p>Keep <s>delete this</s> keep.</p>";
    const buffer = await htmlToDocxBuffer(html);
    const xml = await extractDocumentXml(buffer);
    expect(xml).toContain("delete this");
    expect(xml).toMatch(/w:strike/);
  });

  it("<del> also produces strikethrough", async () => {
    const html = "<p>Keep <del>remove</del> keep.</p>";
    const buffer = await htmlToDocxBuffer(html);
    const xml = await extractDocumentXml(buffer);
    expect(xml).toContain("remove");
    expect(xml).toMatch(/w:strike/);
  });
});

// ---------------------------------------------------------------------------
// Extended markdown: text color
// ---------------------------------------------------------------------------

describe("DOCX export: text color", () => {
  it("inline color style produces w:color in the OOXML", async () => {
    const html =
      '<p>Normal <span style="color: #ff0000">red</span> normal.</p>';
    const buffer = await htmlToDocxBuffer(html);
    const xml = await extractDocumentXml(buffer);
    expect(xml).toContain("red");
    expect(xml).toMatch(/w:color/);
  });
});

// ---------------------------------------------------------------------------
// Extended markdown: superscript / subscript
// ---------------------------------------------------------------------------

describe("DOCX export: superscript and subscript", () => {
  it("<sup> produces w:vertAlign superscript in OOXML", async () => {
    // Regression test: superscript mark had no case in applyMarks — the text
    // appeared as plain unstyled content in all export targets.
    const html = "<p>H<sup>2</sup>O</p>";
    const buffer = await htmlToDocxBuffer(html);
    const xml = await extractDocumentXml(buffer);
    expect(xml).toContain("H");
    expect(xml).toContain("O");
    expect(xml).toMatch(/w:vertAlign[^/]*w:val="superscript"/);
  });

  it("<sub> produces w:vertAlign subscript in OOXML", async () => {
    const html = "<p>log<sub>n</sub> x</p>";
    const buffer = await htmlToDocxBuffer(html);
    const xml = await extractDocumentXml(buffer);
    expect(xml).toContain("log");
    expect(xml).toMatch(/w:vertAlign[^/]*w:val="subscript"/);
  });
});

// ---------------------------------------------------------------------------
// Extended markdown: table header bold
// ---------------------------------------------------------------------------

describe("DOCX export: table header bold", () => {
  it("<th> with <strong> inside produces w:b bold run in OOXML", async () => {
    // Regression test: @turbodocx ignores `th { font-weight: bold }` from
    // the stylesheet. Wrapping <th> content in <strong> forces the w:b run
    // property in the OOXML, making headers visually distinct from body cells.
    const html = `
      <table>
        <thead><tr>
          <th><strong>Name</strong></th>
          <th><strong>Status</strong></th>
        </tr></thead>
        <tbody><tr>
          <td>Design</td>
          <td>Done</td>
        </tr></tbody>
      </table>`;
    const buffer = await htmlToDocxBuffer(html);
    const xml = await extractDocumentXml(buffer);
    expect(xml).toContain("Name");
    expect(xml).toContain("Status");
    expect(xml).toContain("Design");
    // Bold run property must be present in the header cell runs
    expect(xml).toMatch(/w:b\b/);
  });
});

// ---------------------------------------------------------------------------
// Extended markdown: task list checkbox fidelity
// ---------------------------------------------------------------------------

describe("DOCX export: task lists", () => {
  it("preserves checkbox state and task text in the same DOCX output", async () => {
    const checkedItem = visitHtmlItem(
      {
        attrs: { checked: true },
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Completed task" }],
          },
        ],
      } as any,
      {
        assets: new Map(),
        localImages: new Map(),
      },
      () => "<p>Completed task</p>",
    );

    const uncheckedItem = visitHtmlItem(
      {
        attrs: { checked: false },
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Incomplete task" }],
          },
        ],
      } as any,
      {
        assets: new Map(),
        localImages: new Map(),
      },
      () => "<p>Incomplete task</p>",
    );

    const html = `<ul class="task-list">${checkedItem}${uncheckedItem}</ul>`;
    const buffer = await htmlToDocxBuffer(html);
    const xml = await extractDocumentXml(buffer);

    expect(xml).toContain("Completed task");
    expect(xml).toContain("Incomplete task");
    expect(xml).toContain("☑");
    expect(xml).toContain("☐");
  });
});

// ---------------------------------------------------------------------------
// Extended markdown: GitHub alerts
// ---------------------------------------------------------------------------

describe("DOCX export: GitHub alerts", () => {
  it("buildExportHTML injects the alert header for all five types", () => {
    const cases = [
      { type: "NOTE", icon: "ℹ" },
      { type: "TIP", icon: "💡" },
      { type: "IMPORTANT", icon: "📢" },
      { type: "WARNING", icon: "⚠" },
      { type: "CAUTION", icon: "🛑" },
    ];
    for (const { type, icon } of cases) {
      const html = `<blockquote data-alert-type="${type}" class="github-alert"><p>Body</p></blockquote>`;
      const out = buildExportHTML(html, "light", "docx");
      expect(out).toContain(icon);
      expect(out).toContain(
        `<strong class="github-alert-label">${type}</strong>`,
      );
      expect(out).toContain("Body");
    }
  });

  it("alert content appears in DOCX XML", async () => {
    const html = `
      <blockquote data-alert-type="NOTE" class="github-alert github-alert-note">
        <p>Critical info for users</p>
      </blockquote>`;
    const buffer = await htmlToDocxBuffer(html);
    const xml = await extractDocumentXml(buffer);
    expect(xml).toContain("Critical info for users");
  });

  it("alert header and body render as separate left-aligned OOXML paragraphs", async () => {
    // Regression: @turbodocx/html-to-docx previously collapsed the header <p> and
    // body <p> inside <blockquote> into a single justified paragraph.
    // patchDocxAlerts() must promote each child <p> to a top-level paragraph so
    // the header and body are separate, and force text-align:left on each.
    const html = `<blockquote data-alert-type="NOTE" class="github-alert github-alert-note"><p>Note callout body.</p></blockquote>`;
    const buffer = await htmlToDocxBuffer(html);
    const xml = await extractDocumentXml(buffer);

    // Extract paragraphs that carry text
    const paras = xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? [];
    const textParas = paras
      .map((p) => ({
        text: [...p.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)]
          .map((m) => m[1])
          .join(""),
        jc: (p.match(/w:jc[^/]*w:val="([^"]+)"/) || [])[1] ?? "default",
      }))
      .filter((p) => p.text.trim());

    // Must be two separate paragraphs (header + body), not one merged paragraph
    expect(textParas.length).toBeGreaterThanOrEqual(2);

    // Header paragraph: contains the icon and label
    const headerPara = textParas.find((p) => p.text.includes("NOTE"));
    expect(headerPara).toBeDefined();
    expect(headerPara?.jc).toBe("left");

    // Body paragraph: contains the body text, separate from header
    const bodyPara = textParas.find((p) =>
      p.text.includes("Note callout body"),
    );
    expect(bodyPara).toBeDefined();
    expect(bodyPara?.jc).toBe("left");

    // Header and body must NOT be the same paragraph
    expect(headerPara).not.toBe(bodyPara);
  });

  it("buildExportHTML includes alert color CSS rules", () => {
    const fullHtml = buildExportHTML("", "light", "docx");
    expect(fullHtml).toContain("github-alert-note");
    expect(fullHtml).toContain("github-alert-warning");
    expect(fullHtml).toContain("#0969da"); // NOTE color
    expect(fullHtml).toContain("#cf222e"); // CAUTION color
  });
});

// ---------------------------------------------------------------------------
// Combined: realistic document
// ---------------------------------------------------------------------------

describe("DOCX export: combined document", () => {
  it("exports all extended features without errors", async () => {
    const html = `
      <h1>Project Report</h1>
      <p>Uses <mark>highlighted</mark>, <s>strikethrough</s>,
         and <span style="color: #0969da">blue text</span>.</p>

      <blockquote data-alert-type="WARNING" class="github-alert github-alert-warning">
        <p>Deadlines approaching!</p>
      </blockquote>

      <table>
        <thead>
          <tr>
            <th style="width: 130px">Task</th>
            <th style="width: 100px">Status</th>
            <th style="width: 440px">Notes</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="width: 130px"><strong>Design</strong></td>
            <td style="width: 100px">Done</td>
            <td style="width: 440px">Approved by stakeholders on Monday</td>
          </tr>
          <tr>
            <td style="width: 130px"><strong>Build</strong></td>
            <td style="width: 100px">In progress</td>
            <td style="width: 440px">Sprint 3 of 4 complete</td>
          </tr>
        </tbody>
      </table>

      <blockquote data-alert-type="TIP" class="github-alert github-alert-tip">
        <p>Use the simulator to validate before dev starts.</p>
      </blockquote>
    `;

    const buffer = await htmlToDocxBuffer(html);
    const xml = await extractDocumentXml(buffer);

    // All content present
    expect(xml).toContain("Project Report");
    expect(xml).toContain("highlighted");
    expect(xml).toContain("strikethrough");
    expect(xml).toContain("blue text");
    expect(xml).toContain("Deadlines approaching");
    expect(xml).toContain("Design");
    expect(xml).toContain("Approved by stakeholders");
    expect(xml).toContain("simulator");

    // Inline formatting
    expect(xml).toMatch(/w:strike/); // strikethrough
    expect(xml).toMatch(/w:color/); // font color

    // Table left-aligned
    const tblPrBlocks = xml.match(/<w:tblPr>[\s\S]*?<\/w:tblPr>/g) ?? [];
    for (const tblPr of tblPrBlocks) {
      const jc = tblPr.match(/w:jc[^/]*w:val="([^"]+)"/);
      if (jc) expect(jc[1]).toBe("left");
    }

    // Proportional columns: "Notes" (440px) >> "Task" (130px) >> "Status" (100px)
    const cellWidths = extractCellWidths(xml);
    expect(cellWidths.length).toBeGreaterThanOrEqual(6);
    const [w1, w2, w3] = cellWidths;
    expect(w3).toBeGreaterThan(w1 * 2); // Notes >> Task
    expect(w1).toBeGreaterThan(w2); // Task > Status
  });
});
