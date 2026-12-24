// Frames a raw screenshot with margins and draws callout bubbles in them.
// side: "left" | "right" (margin columns) or "top" | "bottom" (bands).
// The site shows shots in a column about TARGET px wide. Side columns are used only
// while the composite fits BUDGET; otherwise their bubbles move to the bands, so the
// app content keeps its size. Bubbles, rings and lines scale with the composite so
// bubble text always displays at about FONT px.
const path = require("path");
const { chromium } = require("@playwright/test");

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const NAVY = "#0B2A55";
const GOLD = "#FEC32F";
const BG = "#EEF2F8";
const TARGET = 784; // docs content column width (custom.css)
const BUDGET = 900; // widest composite that keeps the app content readable
const MIN_SCALE = 0.85; // below this the app content is flagged as too small
const M = 230; // margin column width
const PAD = 24;
const FONT = 15;
const GAP = 14;
const MIN_BW = 160; // narrowest band bubble

async function compose(raw, clip, items, file) {
  const iw = Math.round(clip.width);
  const ih = Math.round(clip.height);
  const rects = items.map((it) => {
    // Clip the target to the capture, so a ring never runs off the image.
    const x0 = Math.max(0, it.rect.x - clip.x);
    const y0 = Math.max(0, it.rect.y - clip.y);
    const r = {
      x: x0,
      y: y0,
      w: Math.min(iw, it.rect.x - clip.x + it.rect.width) - x0,
      h: Math.min(ih, it.rect.y - clip.y + it.rect.height) - y0,
    };
    return { text: it.text, r, pad: it.pad ?? 4, side: it.side || (r.x + r.w / 2 < iw / 2 ? "left" : "right") };
  });
  const cols = new Set(rects.filter((r) => r.side === "left" || r.side === "right").map((r) => r.side));
  if (iw + PAD * 2 + cols.size * M > BUDGET) {
    for (const r of rects) {
      if (r.side === "left" || r.side === "right") r.side = r.r.y + r.r.h / 2 < ih / 2 ? "top" : "bottom";
    }
    cols.clear();
  }
  // The site shows a shot at its CSS size (half its pixels), capped at TARGET wide
  // (theme/index.ts), so it shrinks by TARGET / W. S cancels that for bubbles, rings and lines.
  const S = Math.max(1, (iw + PAD * 2 + cols.size * M) / TARGET);
  // A band holds one row of bubbles at least MIN_BW wide; when one is crowded, every
  // other bubble (in x order) moves to the opposite band.
  const perRow = Math.max(1, Math.floor((iw + PAD * S) / ((MIN_BW + GAP) * S)));
  for (const [from, to] of [["top", "bottom"], ["bottom", "top"]]) {
    const g = rects.filter((r) => r.side === from).sort((a, b) => a.r.x - b.r.x);
    const room = perRow - rects.filter((r) => r.side === to).length;
    if (g.length > perRow) g.filter((_, k) => k % 2).slice(0, room).forEach((r) => (r.side = to));
  }
  const browser = await chromium.launch({ executablePath: CHROME });
  const page = await browser.newPage({
    viewport: { width: Math.ceil((iw + PAD * 2 + cols.size * M) * S), height: Math.ceil(ih + 1200 * S) },
    deviceScaleFactor: 2,
  });
  const html = `<!doctype html><meta charset=utf-8><style>
    body{margin:0;background:${BG};font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif}
    #img{position:absolute;width:${iw}px;height:${ih}px;border-radius:${8 * S}px;box-shadow:0 ${4 * S}px ${18 * S}px rgba(11,42,85,.18),0 0 0 ${S}px #cbd5e1;overflow:hidden}
    #img img{width:100%;height:100%;display:block}
    .ring{position:absolute;border:${2.5 * S}px solid ${GOLD};border-radius:${7 * S}px;box-shadow:0 0 0 ${S}px rgba(11,42,85,.4)}
    .bub{position:absolute;box-sizing:border-box;padding:${9 * S}px ${12 * S}px;background:${NAVY};color:#fff;font-size:${FONT * S}px;line-height:1.35;font-weight:600;border-radius:${10 * S}px;border:${2 * S}px solid ${GOLD};box-shadow:0 ${3 * S}px ${10 * S}px rgba(11,42,85,.25)}
    .badge{position:absolute;box-sizing:border-box;width:${26 * S}px;height:${26 * S}px;border-radius:50%;background:${GOLD};color:${NAVY};border:${2 * S}px solid ${NAVY};font-size:${14 * S}px;font-weight:800;display:flex;align-items:center;justify-content:center;z-index:2}
    svg{position:absolute;left:0;top:0;overflow:visible}
  </style><div id=img><img src="data:image/png;base64,${raw.toString("base64")}"></div><svg></svg>`;
  await page.setContent(html);
  const size = await page.evaluate(
    ({ rects, iw, ih, S, M, PAD, GAP, GOLD, NAVY }) => {
      const pad = PAD * S;
      const gap = GAP * S;
      const ns = "http://www.w3.org/2000/svg";
      const by = (s) => rects.map((it, i) => ({ it, i })).filter((n) => n.it.side === s);
      const bubbles = rects.map((it) => {
        const b = document.createElement("div");
        b.className = "bub";
        b.textContent = it.text;
        document.body.appendChild(b);
        return b;
      });
      const ml = by("left").length ? M * S : 0;
      const mr = by("right").length ? M * S : 0;
      const W = iw + pad * 2 + ml + mr;
      // Band bubbles share one row each; widths shrink to fit the row.
      for (const s of ["top", "bottom"]) {
        const g = by(s);
        const bw = Math.min(260 * S, (W - pad - (g.length - 1) * gap) / Math.max(1, g.length));
        for (const n of g) {
          bubbles[n.i].style.width = bw + "px";
          // A line that would run far across the image becomes matching number badges.
          const reach = s === "top" ? n.it.r.y : ih - n.it.r.y - n.it.r.h;
          if (reach > ih * 0.2) {
            n.it.badge = true;
            bubbles[n.i].style.paddingLeft = 46 * S + "px";
          }
        }
      }
      for (const s of ["left", "right"]) for (const n of by(s)) bubbles[n.i].style.width = M * S - 34 * S + "px";
      const bandH = (s) => {
        const g = by(s);
        return g.length ? Math.max(...g.map((n) => bubbles[n.i].offsetHeight)) + 36 * S : 0;
      };
      const mt = bandH("top");
      const mb = bandH("bottom");
      const ox = pad + ml;
      const oy = pad + mt;
      let H = oy + ih + mb + pad;
      const img = document.getElementById("img");
      img.style.left = ox + "px";
      img.style.top = oy + "px";
      const svg = document.querySelector("svg");
      const links = [];
      const ringOf = (it) => {
        const p = it.pad * S;
        return { x0: ox + it.r.x - p, y0: oy + it.r.y - p, x1: ox + it.r.x + it.r.w + p, y1: oy + it.r.y + it.r.h + p };
      };
      for (const it of rects) {
        const r = ringOf(it);
        const ring = document.createElement("div");
        ring.className = "ring";
        ring.style.cssText = `left:${r.x0}px;top:${r.y0}px;width:${r.x1 - r.x0}px;height:${r.y1 - r.y0}px`;
        document.body.appendChild(ring);
      }
      // Columns: stack by target centre, keep inside the image height where possible.
      for (const s of ["left", "right"]) {
        const g = by(s).sort((a, b) => a.it.r.y + a.it.r.h / 2 - (b.it.r.y + b.it.r.h / 2));
        let minTop = oy;
        const tops = g.map((n) => {
          const bh = bubbles[n.i].offsetHeight;
          const top = Math.max(oy + n.it.r.y + n.it.r.h / 2 - bh / 2, minTop);
          minTop = top + bh + gap;
          return top;
        });
        const over = minTop - gap - (oy + ih);
        const shift = over > 0 ? Math.min(over, Math.max(0, tops[0] - oy)) : 0;
        g.forEach((n, k) => {
          const b = bubbles[n.i];
          const top = tops[k] - shift;
          const x = s === "left" ? pad / 2 : ox + iw + 18 * S;
          b.style.left = x + "px";
          b.style.top = top + "px";
          H = Math.max(H, top + b.offsetHeight + pad);
          links.push({ bx: s === "left" ? x + b.offsetWidth : x, by: top + b.offsetHeight / 2, it: n.it });
        });
      }
      // Bands: one row, ordered by target x so leader lines don't cross.
      for (const s of ["top", "bottom"]) {
        const g = by(s).sort((a, b) => a.it.r.x + a.it.r.w / 2 - (b.it.r.x + b.it.r.w / 2));
        const lefts = g.map((n) => ox + n.it.r.x + n.it.r.w / 2 - bubbles[n.i].offsetWidth / 2);
        for (let k = 0; k < g.length; k++) lefts[k] = Math.max(lefts[k], k ? lefts[k - 1] + bubbles[g[k - 1].i].offsetWidth + gap : pad / 2);
        for (let k = g.length - 1; k >= 0; k--) {
          const bw = bubbles[g[k].i].offsetWidth;
          const limit = k < g.length - 1 ? lefts[k + 1] - gap - bw : W - pad / 2 - bw;
          lefts[k] = Math.max(pad / 2, Math.min(lefts[k], limit));
        }
        g.forEach((n, k) => {
          const b = bubbles[n.i];
          const bh = b.offsetHeight;
          const top = s === "top" ? oy - 36 * S - bh : oy + ih + 36 * S;
          b.style.left = lefts[k] + "px";
          b.style.top = top + "px";
          const cx = ox + n.it.r.x + n.it.r.w / 2;
          const bx = Math.max(lefts[k] + 14 * S, Math.min(lefts[k] + b.offsetWidth - 14 * S, cx));
          links.push({ bx, by: s === "top" ? top + bh : top, it: n.it });
        });
      }
      let badgeNo = 0;
      const badge = (n, x, y) => {
        const d = document.createElement("div");
        d.className = "badge";
        d.textContent = n;
        d.style.cssText = `left:${x}px;top:${y}px`;
        document.body.appendChild(d);
      };
      for (const { bx, by: byy, it } of links) {
        const r = ringOf(it);
        if (it.badge) {
          const n = String(++badgeNo);
          const b = bubbles[rects.indexOf(it)];
          const bd = 26 * S;
          badge(n, parseFloat(b.style.left) + 12 * S, parseFloat(b.style.top) + (b.offsetHeight - bd) / 2);
          badge(n, r.x0 - bd / 2, r.y0 - bd / 2);
          continue;
        }
        let ex = Math.max(r.x0 + 6 * S, Math.min(r.x1 - 6 * S, bx));
        let ey = Math.max(r.y0 + 6 * S, Math.min(r.y1 - 6 * S, byy));
        if (it.side === "left") ex = r.x0;
        else if (it.side === "right") ex = r.x1;
        else if (it.side === "top") ey = r.y0;
        else ey = r.y1;
        const line = document.createElementNS(ns, "line");
        for (const [k, v] of Object.entries({ x1: bx, y1: byy, x2: ex, y2: ey, stroke: GOLD, "stroke-width": 2.5 * S, "stroke-linecap": "round" })) line.setAttribute(k, v);
        svg.appendChild(line);
        const dot = document.createElementNS(ns, "circle");
        for (const [k, v] of Object.entries({ cx: ex, cy: ey, r: 5 * S, fill: GOLD, stroke: NAVY, "stroke-width": 1.5 * S })) dot.setAttribute(k, v);
        svg.appendChild(dot);
      }
      svg.setAttribute("width", W);
      svg.setAttribute("height", H);
      return { W: Math.ceil(W), H: Math.ceil(H) };
    },
    { rects, iw, ih, S, M, PAD, GAP, GOLD, NAVY },
  );
  await page.screenshot({ path: file, clip: { x: 0, y: 0, width: size.W, height: size.H } });
  await browser.close();
  const shown = Math.min(1, TARGET / size.W);
  if (shown < MIN_SCALE) console.warn(`SHOT SMALL ${path.basename(file)} displays at ${Math.round(shown * 100)}%`);
}

module.exports = { compose, TARGET, MIN_SCALE };
