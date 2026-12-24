// Contact sheet of generated shots, for a quick visual review.
//   node scripts/docs-screenshots/contact.js name1 name2 ... -> $TMPDIR/contact.png
const fs = require("fs");
const path = require("path");
const { chromium } = require("@playwright/test");

(async () => {
  const dir = path.resolve(__dirname, "../../docs/site/shots");
  const names = process.argv.slice(2);
  const out = process.env.CONTACT_OUT || "/tmp/contact.png";
  const cells = names
    .filter((n) => fs.existsSync(path.join(dir, n + ".png")))
    .map(
      (n) =>
        `<figure><img src="data:image/png;base64,${fs.readFileSync(path.join(dir, n + ".png")).toString("base64")}"><figcaption>${n}</figcaption></figure>`,
    )
    .join("");
  const b = await chromium.launch({
    executablePath:
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  });
  const p = await b.newPage({ viewport: { width: 1800, height: 900 } });
  await p.setContent(
    `<style>body{margin:8px;background:#fff;font:12px sans-serif;display:grid;grid-template-columns:1fr 1fr;gap:8px}figure{margin:0;border:1px solid #ccc}img{width:100%;display:block}</style>${cells}`,
  );
  await p.screenshot({ path: out, fullPage: true });
  await b.close();
})();
