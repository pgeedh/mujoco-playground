// Clicks through the site like a visitor: home -> loader warm-up -> story -> mission end card -> next mission.
// usage: node scripts/dev/flow.mjs <desktop|offline|phone> <outdir> [mission]
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(new URL("../../web/package.json", import.meta.url))("playwright-core");
const [mode, out, id = "franka"] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio"] });
const page = await b.newPage({ viewport: mode === "phone" ? { width: 390, height: 844 } : { width: 1440, height: 860 } }); page.setDefaultTimeout(25000);
let bad = 0; const check = (n, ok) => { if (!ok) bad++; console.log(ok ? "ok  " : "FAIL", n); };
page.on("pageerror", (e) => { bad++; console.log("PAGEERROR", e.message); });
const shot = (n) => page.screenshot({ path: `${out}/${mode}_${n}.jpg`, type: "jpeg", quality: 85 });
let fail = mode === "offline", heavy = 0;
await page.route("**/assets/scenes/**", async (r) => { heavy++; if (fail && heavy > 5) return r.abort(); await new Promise((s) => setTimeout(s, 60)); return r.continue(); });
try {
  await page.goto(`http://localhost:${process.env.PORT || 8080}/?quality=high`); await page.waitForSelector("#menu .card"); await page.waitForTimeout(600);
  check("home loads no mission files", heavy === 0); await shot("home");
  if (mode === "desktop") { await page.hover(`[data-id=rover]`); await page.waitForTimeout(900); await shot("home_hover"); }
  await page.click(`[data-id=${id}]`); await page.waitForTimeout(500);
  await shot("loader"); check("loader visible", await page.isVisible("#loader"));
  if (mode === "offline") { await page.waitForSelector("#loader button:not([disabled])"); check("offers retry", (await page.textContent("#loader button")) === "Try again"); await shot("failed"); fail = false; await page.click("#loader button"); }
  await page.waitForFunction(() => document.querySelector("#loader button").textContent === "Start mission"); await page.waitForTimeout(400); await shot("ready");
  check("sim held until start", await page.evaluate(() => demo.params.paused)); await page.keyboard.press("Enter");
  await page.waitForTimeout(500); check("story opens on its first card", await page.evaluate(() => demo.storyboard.active && demo.storyboard.i === 0)); await shot("story");
  await page.keyboard.press("Escape"); await page.waitForTimeout(400); check("menu stays closed after skipping story", !(await page.isVisible("#menu"))); check("sim running", await page.evaluate(() => !demo.params.paused));
  check("tutorial starts", await page.isVisible("#coach")); await shot("coach");
  const press = { g1: ["w", "a", "f", "g"], franka: ["w", "f", " ", "Tab"], rover: ["w", "a", " ", "m"] }[id];
  for (const k of press) { await page.keyboard.down(k); await page.waitForTimeout(1500); await page.keyboard.up(k); await page.waitForTimeout(800); if (k === press[0]) check("clock held in tutorial", await page.evaluate(() => demo.bench.time === 0)); }
  check("tutorial completes by doing it", !(await page.isVisible("#coach"))); check("mission starts fresh", await page.evaluate(() => demo.bench.state === "ready" && !demo.bench.hold)); await shot("play");
  await page.evaluate(() => { demo.bench.state = "running"; demo.bench.time = 88; demo.bench._finish(false); }); await page.waitForSelector("#endcard:not([hidden])"); await page.waitForTimeout(500); await shot("end");
  console.log("links", JSON.stringify(await page.$$eval("#endcard a", (a) => a.map((x) => x.href))));
  if (mode === "phone") {
    await page.click("#endcard [data-a=next]"); await page.waitForTimeout(2500); check("film plays", await page.evaluate(() => { const v = document.querySelector("#film video"); return !document.getElementById("film").hidden && v.currentTime > 0.5; })); await shot("film");
    check("caption shows", await page.evaluate(() => document.querySelector("#film p.on")?.textContent.length > 5));
    await page.click("#film button"); const last = id === "g1";
    if (last) { await page.waitForSelector("#endcard:not([hidden])"); check("finale card", (await page.textContent("#endcard .out")) === "The end"); await shot("finale"); }
    else { await page.waitForFunction(() => document.querySelector("#loader button").textContent === "Start mission"); await page.click("#loader button"); await page.waitForTimeout(500); check("film replaces the story intro", await page.evaluate(() => !demo.storyboard.active && !demo.params.paused)); console.log("now in", await page.evaluate(() => demo.env.id)); }
  }
  if (mode === "desktop") {
    await page.click("#endcard [data-a=retry]"); check("play again resets", await page.evaluate(() => demo.bench.state === "ready" && document.getElementById("endcard").hidden));
    await page.evaluate(() => { demo.bench.state = "running"; demo.bench._finish(false); }); await page.waitForSelector("#endcard:not([hidden])"); await page.click("#endcard [data-a=menu]"); check("all missions returns home", await page.isVisible("#menu"));
    check("nothing covers the home screen", !(await page.isVisible("#endcard")));
  }
} catch (e) { bad++; console.log("FAIL", e.message.split("\n")[0]); await shot("error"); } finally { await b.close(); }
console.log(mode, "problems:", bad); process.exit(bad ? 1 : 0);
