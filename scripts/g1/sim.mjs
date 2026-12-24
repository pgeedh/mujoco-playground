// Runs the real G1 controller + mission + MuJoCo WASM in node (no graphics), much faster than real time.
// usage: node --experimental-default-type=module scripts/g1/sim.mjs <mission|walk|block|jets|repeat> [seed] [path/to/controller.js]
import { setup } from "./harness.mjs";
import { autopilot } from "./autopilot.mjs";
import { pathToFileURL } from "node:url";
const [, , mode = "mission", seedArg = "0", path] = process.argv, seed = +seedArg;
const { ctl, data, dt, m, step, pose, hold, place } = await setup(path ? { controller: pathToFileURL(path).href } : {});
ctl.reset(data, seed);
const T0 = performance.now(), out = {};
if (mode === "walk") {
  for (const [name, keys, t] of [["straight", ["KeyW"], 6], ["circle L", ["KeyW", "KeyA"], 14], ["circle R", ["KeyW", "KeyD"], 14], ["spin", ["KeyA"], 6], ["back", ["KeyS"], 3], ["stop", [], 3]]) { hold(...keys); const a = pose(); for (let i = 0; i < t / dt; i++) step(); const b = pose(); out[name] = [+(b.x - a.x).toFixed(2), +(b.y - a.y).toFixed(2)]; }
  out.falls = ctl.falls;
} else if (mode === "block") {       // walk straight at solid things for 8 s; report how far past the surface the pelvis got
  const go = (n, x, y, yaw, depth) => { ctl.reset(data, seed); place(x, y, yaw); hold("KeyW"); let worst = -9; for (let i = 0; i < 8 / dt; i++) { step(); worst = Math.max(worst, depth(pose())); } out[n] = { penetration_m: +worst.toFixed(2), falls: ctl.falls }; };
  go("bio-shield plinth", 6.9, 0, 0, (p) => 3.4 - Math.hypot(p.x - 12, p.y)); go("concrete shield", 3.2, -2.3, 0, (p) => p.x - 4.8); go("steam generator", 4, -6, 0, (p) => 1.25 - Math.hypot(p.x - 7, p.y + 6));
  go("north wall", 3.6, 6.8, Math.PI / 2, (p) => p.y - 9); go("terminal", 1, -2.8, -Math.PI / 2, (p) => -4.55 - p.y); go("turbine", 16.2, -1, 0, (p) => p.x - 17.8);
} else if (mode === "jets") {        // stand / walk across each jet 1.2 m downstream
  for (const c of m.cfg.candidates) for (const [n, s] of [["1.0m", 1.0], ["2.0m", 2.0]]) {
    ctl.reset(data, seed); const yaw = Math.atan2(c.dir[1], c.dir[0]); place(c.x + s * c.dir[0], c.y + s * c.dir[1], yaw + Math.PI / 2); hold();
    let F = 0; const a = pose(); for (let k = 0; k < 3 / dt; k++) { step(); F = Math.max(F, m.jets.load); } const b = pose();
    out[`${c.id}@${n}`] = { peak_N: +F.toFixed(0), pushed_m: +((b.x - a.x) * Math.cos(yaw) + (b.y - a.y) * Math.sin(yaw)).toFixed(2), falls: ctl.falls };
  }
} else if (mode === "repeat") {
  const run = () => { ctl.reset(data, seed); hold("KeyW", "KeyA"); for (let i = 0; i < 10 / dt; i++) step(); return Array.from(data.qpos); };
  const a = run(), b = run(); out.max_difference_after_10s = Math.max(...a.map((v, i) => Math.abs(v - b[i])));
} else {
  const ap = autopilot(ctl, data); let t = 0;
  while (t < 300 && !m.finished && !m.dead) { if (Math.round(t / dt) % 25 === 0) { ap(); m.update(data, 0.05); } const n = ctl.falls; step(); t += dt; if (ctl.falls > n) (out.fell_at ||= []).push([+pose().x.toFixed(1), +pose().y.toFixed(1), +t.toFixed(0), +m.jets.load.toFixed(0)]); }
  Object.assign(out, { seed, success: m.isSuccess(), time: +t.toFixed(1), score: +m.score(t, 300, m.isSuccess()).toFixed(1), dead: m.dead, pos: [pose().x, pose().y].map((v) => +v.toFixed(1)), goal: ap.goal(), leaks: m.sources.map((s) => s.id + (s.found ? '+' : '-')).join(' '), tags: m.tags.map((q) => [+q.x.toFixed(1), +q.y.toFixed(1)]), ...m.getMetrics() });
}
out.sim_speed = "x" + (data.time / ((performance.now() - T0) / 1000)).toFixed(1);
console.log(mode, JSON.stringify(out)); process.exit(0);
