// Breaks the connection while the page loads: one lost request must recover, and staying offline must offer a reload.
// Run against the production build: PORT=8090 node scripts/dev/network.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(new URL("../../web/package.json", import.meta.url))("playwright-core");
const b = await chromium.launch({ channel: "chrome", headless: true }); let bad = 0;
for (const [name, drops, want] of [["one dropped request recovers", 1, "#menu .card"], ["offline shows a reload button", 99, "#reload"]]) {
  const p = await b.newPage(); let n = 0;
  await p.route(/build\/play-/, (r) => (n++ < drops ? r.abort() : r.continue()));
  await p.goto(`http://localhost:${process.env.PORT || 8090}/`);
  const ok = await p.waitForSelector(want, { timeout: 8000 }).then(() => true, () => false); if (!ok) bad++;
  console.log(ok ? "ok  " : "FAIL", name, `(${n} requests)`); await p.close();
}
await b.close(); process.exit(bad ? 1 : 0);
