// Captures the documentation screenshots from a real VS Code window.
//   npm run build:debug && node scripts/docs-screenshots/capture.js [group ...]
// Groups are defined in ./groups/*.js; with no argument every group runs.
const fs = require("fs");
const path = require("path");
const mock = require("./mockOllama");
const L = require("./lib");

(async () => {
  const wanted = process.argv.slice(2);
  const dir = path.join(__dirname, "groups");
  const names = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".js"))
    .map((f) => f.replace(/\.js$/, ""))
    .filter((n) => !wanted.length || wanted.includes(n));
  const server = await mock.start(11435);
  let failed = 0;
  for (const n of names) {
    console.log("== group", n);
    try {
      await require(path.join(dir, n)).run(L);
    } catch (e) {
      failed++;
      console.error("group failed:", n, e.message);
    }
  }
  server.close();
  process.exit(failed ? 1 : 0);
})();
