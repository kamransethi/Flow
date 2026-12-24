/**
 * Builds a tiny valid multi-page PDF for tests, with no dependencies.
 *
 * Each page shows "Page <n> <marker>" in Helvetica. Page 1 also carries a
 * link annotation to `linkUri`, so tests can check that external links are
 * intercepted rather than followed. `iccImagePage` (1-based) draws a small
 * image in an ICCBased colour space on that page, which exercises pdf.js's
 * colour-management path.
 */

export interface TestPdfOptions {
  pages?: number;
  marker?: string;
  linkUri?: string;
  iccImagePage?: number;
}

export function buildTestPdf(opts: TestPdfOptions = {}): Uint8Array {
  const pages = opts.pages ?? 3;
  const marker = opts.marker ?? "alpha";
  const objects: string[] = [];
  // 1 catalog, 2 pages, 3 font, then (page, content) pairs from 4.
  const pageObj = (i: number) => 4 + i * 2;
  const contentObj = (i: number) => 5 + i * 2;
  const linkObj = 4 + pages * 2;
  const iccObj = linkObj + 1;
  const imageObj = linkObj + 2;
  const iccIndex = (opts.iccImagePage ?? 0) - 1;

  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Count ${pages} /Kids [${Array.from(
    { length: pages },
    (_, i) => `${pageObj(i)} 0 R`,
  ).join(" ")}] >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";

  for (let i = 0; i < pages; i++) {
    const annots = i === 0 && opts.linkUri ? ` /Annots [${linkObj} 0 R]` : "";
    const withImage = i === iccIndex;
    const xobjects = withImage ? ` /XObject << /Im1 ${imageObj} 0 R >>` : "";
    objects[pageObj(i)] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 300] ` +
      `/Resources << /Font << /F1 3 0 R >>${xobjects} >> /Contents ${contentObj(i)} 0 R${annots} >>`;
    const stream =
      `BT /F1 24 Tf 40 150 Td (Page ${i + 1} ${marker}) Tj ET` +
      (withImage ? " q 40 0 0 40 320 20 cm /Im1 Do Q" : "");
    objects[contentObj(i)] =
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  }
  if (opts.linkUri) {
    objects[linkObj] =
      `<< /Type /Annot /Subtype /Link /Rect [30 120 380 190] /Border [0 0 0] ` +
      `/A << /S /URI /URI (${opts.linkUri}) >> >>`;
  }
  if (iccIndex >= 0) {
    objects[linkObj] ??= "null";
    // The profile bytes are not a real profile: pdf.js reaches for its colour
    // engine before parsing them, then falls back to /Alternate.
    objects[iccObj] =
      "<< /N 3 /Alternate /DeviceRGB /Length 4 >>\nstream\nicc!\nendstream";
    objects[imageObj] =
      `<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /BitsPerComponent 8 ` +
      `/ColorSpace [/ICCBased ${iccObj} 0 R] /Length 3 >>\nstream\n\u00ff\u0000\u0000\nendstream`;
  }

  // Real PDFs put high-bit bytes in a comment right after the header so tools
  // treat the file as binary; VS Code does the same when choosing an editor.
  let out = "%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n";
  const offsets: number[] = [];
  for (let n = 1; n < objects.length; n++) {
    offsets[n] = out.length;
    out += `${n} 0 obj\n${objects[n]}\nendobj\n`;
  }
  const xrefAt = out.length;
  out += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let n = 1; n < objects.length; n++) {
    out += `${String(offsets[n]).padStart(10, "0")} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return Uint8Array.from(Buffer.from(out, "latin1"));
}
