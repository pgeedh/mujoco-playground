// Phone and tablet checks with touch emulation. usage: node scripts/dev/devices.mjs <phone|tablet> <outdir>
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(new URL("../../web/package.json", import.meta.url))("playwright-core");
const [mode, out] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const size = mode === "phone" ? { width: 390, height: 844 } : { width: 1180, height: 820 };
const b = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--enable-gpu", "--mute-audio"] });
const p = await (await b.newContext({ viewport: size, screen: size, deviceScaleFactor: 2, isMobile: true, hasTouch: true })).newPage(); p.setDefaultTimeout(25000);
let bad = 0, bytes = 0; const urls = [], ok = (n, v) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
p.on("pageerror", (e) => { bad++; console.log("PAGEERROR", e.message); }); p.on("request", (r) => urls.push(r.url()));
p.on("response", async (r) => { bytes += +(r.headers()["content-length"] || 0); });
await p.goto(`http://localhost:${process.env.PORT || 8080}/?skipstory=1`);
if (mode === "phone") {
  await p.waitForSelector("#phone"); await p.waitForTimeout(1500); await p.screenshot({ path: `${out}/phone.png` }); await p.waitForTimeout(4200); await p.screenshot({ path: `${out}/phone2.png` }); await p.waitForTimeout(5000); await p.screenshot({ path: `${out}/phone3.png` });
  ok("film plays by itself", await p.evaluate(() => document.querySelector("#phone video").currentTime > 0.5)); ok("no game or menu", !(await p.$("#menu"))); ok("game never downloaded", !urls.some((u) => /wasm|\.pack|scenes\/|game|play/.test(u)));
  ok("fits one screen", await p.evaluate(() => { const e = document.getElementById("phone"); return e.scrollHeight <= e.clientHeight + 1; })); console.log("links", await p.$$eval("#phone a", (a) => a.map((x) => x.href).join(" "))); console.log("MB downloaded", (bytes / 1e6).toFixed(1));
  await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/phone_side.png` });
} else {
  await p.tap("[data-id=rover]"); await p.waitForFunction(() => document.querySelector("#loader button").textContent === "Start mission"); await p.tap("#loader button"); await p.waitForTimeout(500);
  ok("touch buttons shown", await p.isVisible("#touch [data-k=KeyW]"));
  const cdp = await p.context().newCDPSession(p), box = await (await p.$("#touch [data-k=KeyW]")).boundingBox(), pt = [{ x: box.x + 30, y: box.y + 30 }];
  const at = () => p.evaluate(() => { const q = demo.controller.chaseTarget(demo.data); return [q.x, q.y]; }), a = await at(); await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt }); await p.waitForTimeout(2500); await p.screenshot({ path: `${out}/tablet.png` });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); const c = await at(); ok(`holding Forward drives (${Math.hypot(c[0] - a[0], c[1] - a[1]).toFixed(2)} m)`, Math.hypot(c[0] - a[0], c[1] - a[1]) > 0.8);
  ok("releasing stops the key", await p.evaluate(() => !demo.controller.keys.KeyW));
}
await b.close(); console.log(mode, "problems:", bad); process.exit(bad ? 1 : 0);
