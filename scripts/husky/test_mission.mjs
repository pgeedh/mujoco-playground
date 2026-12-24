// Headless test of the Mars mission: the game's own controller, soil, SLAM and MuJoCo WASM build in node, faster than real time.
//   node scripts/husky/test_mission.mjs soils           slip and sinkage per soil type (straight drive, turn, slope)
//   node scripts/husky/test_mission.mjs mission <seed>  autopilot that only uses the player's keys and the rover's SLAM estimate
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
const web = fileURLToPath(new URL("../../web/", import.meta.url)), A = web + "assets/scenes/rover_mars/";
globalThis.window = { addEventListener() {}, innerHeight: 800 };
const el = () => ({ style: {}, appendChild() {}, set innerHTML(v) {}, getContext: () => null });
globalThis.document = { createElement: el, head: el(), body: el(), getElementById: () => null };
globalThis.fetch = async (u) => { const b = readFileSync(web + u.replace("./", "")); return { json: async () => JSON.parse(b), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; };
const load = (await import(web + "node_modules/@mujoco/mujoco/mujoco.js")).default;
const mj = await load({ wasmBinary: readFileSync(web + "node_modules/@mujoco/mujoco/mujoco.wasm") });
const { MarsController } = await import(web + "src/robots/husky/controller.js");
mj.FS.mkdir("/w"); mj.FS.mkdir("/w/assets"); mj.FS.writeFile("/w/mars.xml", readFileSync(A + "mars.xml"));
for (const f of readdirSync(A + "assets")) if (!f.startsWith(".")) mj.FS.writeFile("/w/assets/" + f, readFileSync(A + "assets/" + f));
const model = mj.MjModel.mj_loadXML("/w/mars.xml"), data = new mj.MjData(model), c = new MarsController();
c.map = { show() {}, hide() {}, draw() {} }; c.bindModel(model, mj, null); await c.load();
const dt = model.opt.timestep, hold = (...k) => { for (const x of ["KeyW", "KeyA", "KeyS", "KeyD", "KeyE", "Space"]) c.keys[x] = k.includes(x); };
const step = () => { c.beforeStep(data, dt); mj.mj_step(model, data); };
const [mode = "soils", arg = "0"] = process.argv.slice(2);

if (mode === "soils") {
  // the collision heightfield must agree with the JS ground lookup
  const r = c.heightData.reduce((a, b) => Math.max(a, b), 0), hd = model.hfield_data; let worst = 0; for (let i = 0; i < hd.length; i++) worst = Math.max(worst, Math.abs(hd[i] * c.mission.zmax - c.heightData[i])); console.log(`heightfield vs JS lookup: ${(worst * 1000).toFixed(3)} mm max difference, relief ${r.toFixed(2)} m`);
  const flat = c._ground.bind(c), soil = c.soilAt;
  for (const [name, w] of [["dune", [1, 0]], ["crust", [0, 0]], ["bedrock", [0, 1]]]) for (const slope of [0, 10, 18]) {
    c.reset(data, 0); c.weather.mean = 0; c.weather.devils = []; const t = Math.tan((slope * Math.PI) / 180);
    c.terra.ground = (x) => 50 + x * t; c.terra.soilAt = () => w; c._ground = c.terra.ground;                      // endless ideal slope, 50 m above the map
    c._setPose(data, -20, 0, 0); { const a = c.jadr, h = -slope * Math.PI / 360; data.qpos[a + 3] = Math.cos(h); data.qpos[a + 4] = 0; data.qpos[a + 5] = Math.sin(h); data.qpos[a + 6] = 0; }
    const run = (T, f) => { const n = Math.round(T / dt); for (let i = 0; i < n; i++) { step(); f && f(); } };
    hold(); run(1.5); const x0 = data.qpos[c.jadr], z0 = c.terra.wheels.reduce((s, q) => s + q.z, 0) / 4; run(3); const creep = data.qpos[c.jadr] - x0;
    hold("KeyW"); run(3); const x1 = data.qpos[c.jadr]; let sl = 0, zf = 0, zr = 0, P = 0, n = 0; run(4, () => { n++; const q = c.terra.wheels; sl += (q[0].slip + q[1].slip + q[2].slip + q[3].slip) / 4; zf += (q[0].z + q[1].z) / 2; zr += (q[2].z + q[3].z) / 2; P += c.loadW; });
    const v = (data.qpos[c.jadr] - x1) / 4 / Math.cos(slope / 57.3); let turn = ""; const load = P / n;
    if (!slope) { const yaw = () => c._pose(data).yaw; hold("KeyA"); run(2); let a = 0, last = yaw(); run(3, () => { const y = yaw(); a += Math.atan2(Math.sin(y - last), Math.cos(y - last)); last = y; }); turn = ` | turn in place ${(a / 3).toFixed(2)} rad/s of 1.40 commanded, ${c.loadW.toFixed(0)} W`; }
    console.log(`${name.padEnd(8)} ${String(slope).padStart(2)} deg: static sinkage ${(z0 * 100).toFixed(2)} cm, parked creep ${(creep * 1000).toFixed(1)} mm/3s, speed ${v.toFixed(2)} m/s, slip ${(sl / n * 100).toFixed(0)}%, sinkage front ${(zf / n * 100).toFixed(1)} rear ${(zr / n * 100).toFixed(1)} cm, ${load.toFixed(0)} W${turn}`);
  }
  c._ground = flat; c.terra.ground = flat; c.terra.soilAt = soil;
} else {
  const seed = +arg; c.reset(data, seed); let t = 0, last = 0, maxErr = 0, nan = 0; const m = c.mission, t0 = performance.now(), slipDune = [0, 0], slipCrust = [0, 0];
  // A* on the orbital knowledge a player has (dunes visible, rocks seen) over a 0.5 m grid
  const G = 0.5, n = Math.round((2 * m.half_extent) / G), cost = new Float32Array(n * n).fill(1), idx = (x, y) => Math.min(n - 1, Math.max(0, Math.floor((y + m.half_extent) / G))) * n + Math.min(n - 1, Math.max(0, Math.floor((x + m.half_extent) / G)));
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = (j + 0.5) * G - m.half_extent, y = (i + 0.5) * G - m.half_extent; let k = 1 + 2.5 * c.soilAt(x, y)[0]; for (const r of m.rocks) if (r.s > 0.12) { const d = Math.hypot(x - r.p[0], y - r.p[1]) - r.s; if (d < 0.65) k += 60; else if (d < 1.2) k += 3; } if (Math.hypot(x - m.lander[0], y - m.lander[1]) < 2.4) k += 80; if (Math.max(Math.abs(x), Math.abs(y)) > 28) k += 50; cost[i * n + j] = k; }
  const plan = (a, b) => { const S = idx(...a), E = idx(...b), g = new Float64Array(n * n).fill(1e9), from = new Int32Array(n * n).fill(-1), open = new Set([S]); g[S] = 0;
    while (open.size) { let u = -1, f = 1e18; for (const k of open) { const h = g[k] + Math.hypot((k % n) - (E % n), Math.floor(k / n) - Math.floor(E / n)); if (h < f) { f = h; u = k; } } if (u === E) break; open.delete(u);
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const i = Math.floor(u / n) + di, j = (u % n) + dj; if ((!di && !dj) || i < 0 || j < 0 || i >= n || j >= n) continue; const k = i * n + j, q = g[u] + Math.hypot(di, dj) * cost[k]; if (q < g[k]) { g[k] = q; from[k] = u; open.add(k); } } }
    const p = []; for (let k = E; k >= 0; k = from[k]) p.push([((k % n) + 0.5) * G - m.half_extent, (Math.floor(k / n) + 0.5) * G - m.half_extent]); return p.reverse().concat([b]); };
  let path = null, phase = -1, turning = 0, stuck = 0, back = 0, side = 1;
  while (t < 420 && !c.isSuccess() && !c.isFailed()) {
    if (Math.round(t / dt) % 25 === 0) {
      const e = c.slam.est; if (c.phase !== phase) { phase = c.phase; path = plan([e.x, e.y], c._goal(e)); }
      while (path.length > 1 && Math.hypot(path[0][0] - e.x, path[0][1] - e.y) < 1.1) path.shift();
      const g = path[0], d = Math.hypot(c._goal(e)[0] - e.x, c._goal(e)[1] - e.y), err = Math.atan2(Math.sin(Math.atan2(g[1] - e.y, g[0] - e.x) - e.yaw), Math.cos(Math.atan2(g[1] - e.y, g[0] - e.x) - e.yaw)), k = [];
      stuck = c.speed < 0.08 && !(phase === 1 && d < 2) && Math.abs(err) < 0.9 ? stuck + 0.1 : 0; if (stuck > 2.5) { back = 5; stuck = 0; side = -side; }      // blocked: back off along the ruts, then swing around
      if (back > 0) { back -= 0.1; hold(back > 2 ? "KeyS" : "KeyW", ...(back > 2 ? [] : [side > 0 ? "KeyA" : "KeyD"])); } else if (phase === 1 && d < 2) hold("KeyE", "Space"); else { const on = turning ? 0.08 : 0.22; turning = Math.abs(err) > on; if (turning) k.push(err > 0 ? "KeyA" : "KeyD"); if (Math.abs(err) < 0.9) k.push("KeyW"); hold(...k); }
    }
    step(); t += dt; maxErr = Math.max(maxErr, c.slam.errSlam); if (!Number.isFinite(data.qpos[c.jadr])) { nan++; break; }
    if (c.speed > 0.2) { const q = c.soil && c.soil[0] > 0.6 ? slipDune : slipCrust; q[0] += c.slip; q[1]++; }
    if (process.env.V && t - last > 20) { last = t; const p = c._pose(data); console.log(`  t=${t.toFixed(0)} phase ${c.phase} pos ${p.x.toFixed(1)},${p.y.toFixed(1)} v ${c.speed.toFixed(2)} batt ${(c.energy / 320).toFixed(0)}% load ${c.loadW.toFixed(0)}W solar ${c.solarW.toFixed(0)}W soil ${c.soil.map((v) => v.toFixed(1))} slip ${c.slip.toFixed(2)} yaw ${p.yaw.toFixed(2)} keys ${Object.keys(c.keys).filter((k) => c.keys[k])} bump ${data.sensordata[0].toFixed(0)} slam ${c.slam.errSlam.toFixed(2)}`); }
  }
  const ok = c.isSuccess();
  console.log(`seed ${seed}: ${ok ? "SUCCESS" : nan ? "NAN" : c.isFailed() ? "FAILED " + c.failReason() : "TIME UP"} in ${t.toFixed(0)} s, ${c.dist.toFixed(0)} m driven, score ${Math.round(c.score(t, 420, ok))}, ${JSON.stringify(c.getMetrics())}, max SLAM error ${maxErr.toFixed(2)} m, mean slip dune ${(100 * slipDune[0] / Math.max(1, slipDune[1])).toFixed(0)}% / firm ${(100 * slipCrust[0] / Math.max(1, slipCrust[1])).toFixed(0)}%, ${(t * 1000 / (performance.now() - t0)).toFixed(0)}x real time`);
  process.exit(ok ? 0 : 1);
}
