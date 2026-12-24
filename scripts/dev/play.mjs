// Headless driver for the real game (GPU Chrome): loads a mission, plays an action script, takes screenshots, prints state.
// usage: node scripts/dev/play.mjs <g1|franka|rover> <outdir> '<json actions>' [query]
// actions: ["shot","name"] | ["keys",["KeyW"],seconds] | ["wait",seconds] | ["eval","js expression using demo"] | ["cam",[x,y,z],[tx,ty,tz]] (free camera, three.js coords)
//          ["fps",seconds]  (mean FPS + physics real-time factor)
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const require = createRequire(new URL("../../web/package.json", import.meta.url));
const { chromium } = require("playwright-core");
const [env, out, script = '[["wait",1],["shot","view"]]', query = "quality=high"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio"] });
const page = await browser.newPage({ viewport: { width: +(process.env.W || 1280), height: +(process.env.H || 720) } });
let errors = 0; const seen = new Set();
page.on("pageerror", (e) => { errors++; console.log("PAGEERROR", e.message, (e.stack || "").split("\n")[1] || ""); });
page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/404|favicon/.test(m.text()) && !seen.has(m.text()) && seen.add(m.text())) console.log(m.type().toUpperCase(), m.text().slice(0, 400)); });
try {
  await page.goto(`http://localhost:${process.env.PORT || 8080}/?skipstory=1&${query}`);
  await page.waitForFunction(() => window.demo && document.getElementById("menu"), null, { timeout: 20000 });
  await page.evaluate(async (id) => { await demo.loadEnv(id); document.getElementById("menu").hidden = true; document.getElementById("menu").style.display = "none"; demo.mujoco_time = performance.now(); demo.params.paused = false; }, env);
  await page.waitForTimeout(1200);
  for (const [op, a, b] of JSON.parse(script)) {
    if (op === "shot") { await page.screenshot({ path: `${out}/${a}.jpg`, type: "jpeg", quality: 88 }); console.log("shot", `${out}/${a}.jpg`); }
    else if (op === "wait") await page.waitForTimeout(a * 1000);
    else if (op === "keys") { for (const k of a) await page.keyboard.down(k); await page.waitForTimeout(b * 1000); for (const k of a) await page.keyboard.up(k); }
    else if (op === "eval") console.log("eval", JSON.stringify(await page.evaluate(a)));
    else if (op === "cam") await page.evaluate(([p, t]) => { demo.cameraMode = "third"; demo.controls.enabled = true; demo._setView({ pos: p, target: t }); }, [a, b]);
    else if (op === "fps") console.log("fps", JSON.stringify(await page.evaluate(async (s) => { const t0 = performance.now(), d0 = demo.data.time; let n = 0; await new Promise((r) => { const f = () => { n++; performance.now() - t0 < s * 1000 ? requestAnimationFrame(f) : r(); }; f(); }); const w = (performance.now() - t0) / 1000; const g = demo.renderer.getContext(), e = g.getExtension("WEBGL_debug_renderer_info"); return { fps: +(n / w).toFixed(1), realtime: +((demo.data.time - d0) / w).toFixed(2), gpu: e && g.getParameter(e.UNMASKED_RENDERER_WEBGL) }; }, a)));
  }
} finally { await browser.close(); }
console.log("page errors:", errors); process.exit(errors ? 1 : 0);
