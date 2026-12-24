// Controller measurements on flat ground, identical for any controller.js:
//   node --experimental-default-type=module scripts/g1/bench_controller.mjs <track|random|push|stand|jump|wet|getup> [seed] [path/to/controller.js]
import { setup } from "./harness.mjs";
import { pathToFileURL } from "node:url";
const [, , mode, seedArg = "0", path] = process.argv, seed = +seedArg;
const H = await setup({ flat: true, wet: mode === "wet", ...(path ? { controller: pathToFileURL(path).href } : {}) }), { ctl, data, dt, mj, model, step, pose, hold } = H;
if (process.env.FEATURES && ctl.features) Object.assign(ctl.features, JSON.parse(process.env.FEATURES));
let s = seed * 7919 + 1; const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }, sec = (t) => Math.round(t / dt), out = {}, start = () => { ctl.reset(data, 0); hold(); };
const vel = () => { const p = pose(), c = Math.cos(p.yaw), q = Math.sin(p.yaw); return [data.qvel[0] * c + data.qvel[1] * q, -data.qvel[0] * q + data.qvel[1] * c, data.qvel[5]]; };
const torso = mj.mj_name2id(model, mj.mjtObj.mjOBJ_BODY.value, "torso_link");
if (mode === "track") {                 // steady-state mean, ripple and rise overshoot per key combination
  for (const [n, ...k] of [["W", "KeyW"], ["S", "KeyS"], ["A", "KeyA"], ["W+A", "KeyW", "KeyA"], ["W+D", "KeyW", "KeyD"], ["Q", "KeyQ"], ["E", "KeyE"], ["W+Shift", "KeyW", "ShiftLeft"], ["W+A+Shift", "KeyW", "KeyA", "ShiftLeft"], ["W+Z", "KeyW", "KeyZ"]]) {
    if (!ctl.shaper && /[QEZ]|Shift/.test(n)) continue; start(); step(sec(1.5)); hold(...k); step(sec(3)); const m = [0, 0, 0], y0 = pose().yaw, N = sec(5); for (let i = 0; i < N; i++) { step(); vel().forEach((v, j) => (m[j] += v / N)); }
    const ref = ctl.shaper ? ctl.shaper.ref : [k.includes("KeyW") ? 1 : k.includes("KeyS") ? -1 : 0, 0, k.includes("KeyA") ? 1 : k.includes("KeyD") ? -1 : 0]; let e = pose().yaw - y0; e = Math.atan2(Math.sin(e), Math.cos(e));
    out[n] = { want: ref.map((v) => +v.toFixed(2)), got: m.map((v) => +v.toFixed(2)), err: +Math.hypot(ref[0] - m[0], ref[1] - m[1], ref[2] - m[2]).toFixed(2), ...(ref[2] ? {} : { heading_drift_deg: +(e * 57.3).toFixed(1) }), falls: ctl.falls };
  }
} else if (mode === "random") {         // 5 simulated minutes of random key mashing
  start(); const K = ctl.shaper ? ["KeyW", "KeyW", "KeyS", "KeyA", "KeyD", "KeyQ", "KeyE", "ShiftLeft"] : ["KeyW", "KeyW", "KeyS", "KeyA", "KeyD"]; for (let t = 0; t < 300; ) { hold(...K.filter(() => rnd() < 0.35)); const d = 0.3 + rnd() * 2; step(sec(d)); t += d; } out.falls_per_5min = ctl.falls;
} else if (mode === "push") {           // largest 0.1 s impulse on the torso survived, walking (W) and idle, by bisection over 3 timings
  const ok = (dir, J, keys) => { for (const w of [0, 0.27, 0.53]) { start(); hold(...keys); step(sec(4 + w)); const p = pose(), a = p.yaw + dir, F = J / 0.1; for (let i = 0; i < sec(0.1); i++) { const q0 = ctl.mission.step.bind(ctl.mission); ctl.mission.step = (d, h) => { q0(d, h); d.xfrc_applied[torso * 6] = F * Math.cos(a); d.xfrc_applied[torso * 6 + 1] = F * Math.sin(a); }; step(); delete ctl.mission.step; } for (let i = 0; i < 30; i++) { step(sec(0.1)); if (ctl.falls || data.qpos[2] < 0.5) return false; } } return true; };
  const keys = seed ? ["KeyW"] : []; for (const [n, d] of [["from behind", 0], ["from front", Math.PI], ["from side", Math.PI / 2]]) { let lo = 0, hi = 80; while (hi - lo > 2.5) { const mid = (lo + hi) / 2; if (ok(d, mid, keys)) lo = mid; else hi = mid; } out[n + (seed ? " (walking)" : " (idle)")] = +lo.toFixed(0); }
} else if (mode === "stand") {
  start(); step(sec(3)); const a = pose(), feet = ["left_ankle_roll_link", "right_ankle_roll_link"].map((n) => mj.mj_name2id(model, mj.mjtObj.mjOBJ_BODY.value, n)); let lifts = 0, up = [0, 0], v2 = 0; const N = sec(60); for (let i = 0; i < N; i++) { step(); feet.forEach((f, k) => { const h = data.xpos[f * 3 + 2] > 0.055; if (h && !up[k]) lifts++; up[k] = h; }); v2 += (data.qvel[0] ** 2 + data.qvel[1] ** 2) / N; }
  const b = pose(); out.drift_m_per_min = +Math.hypot(b.x - a.x, b.y - a.y).toFixed(3); out.yaw_drift_deg = +((b.yaw - a.yaw) * 57.3).toFixed(1); out.steps = lifts; out.sway_mm_s = +(Math.sqrt(v2) * 1000).toFixed(1); out.falls = ctl.falls; if (ctl.mode) out.mode = ctl.mode;
  // stop-from-walking: does it settle?
  if (ctl.shaper) { let n = 0, tt = 0; for (let k = 0; k < 10; k++) { hold(k % 2 ? "KeyW" : "KeyQ"); step(sec(1.5 + 0.13 * k)); hold(); let t = 0; while (ctl.mode !== "stand" && t < 5) { step(sec(0.02)); t += 0.02; } if (ctl.mode === "stand") { n++; tt += t; } step(sec(1)); } out.settled = `${n}/10`; out.settle_s = +(tt / (n || 1)).toFixed(2); out.falls_after = ctl.falls; }
} else if (mode === "jump") {
  let good = 0, best = 0; const N = 12; for (let k = 0; k < N; k++) { start(); if (k % 2) { hold("KeyW"); step(sec(2 + 0.11 * k)); hold(); } step(sec(1 + 0.07 * k)); hold("Space"); step(sec(0.1)); hold(); let z = 0; const feet = ["left_ankle_roll_link", "right_ankle_roll_link"].map((n) => mj.mj_name2id(model, mj.mjtObj.mjOBJ_BODY.value, n)); for (let i = 0; i < sec(5); i++) { step(); z = Math.max(z, Math.min(...feet.map((f) => data.xpos[f * 3 + 2])) - 0.035); } best += z / N; if (z > 0.02 && !ctl.falls && data.qpos[2] > 0.7) good++; else out["f" + k] = [+z.toFixed(3), ctl.falls]; } out.success = `${good}/${N}`; out.mean_clearance_cm = +(best * 100).toFixed(1);
} else if (mode === "wet") {            // walk across a slippery 2.3 m puddle at several speeds / headings
  let falls = 0, n = 0; for (const k of [["KeyW"], ["KeyW", "ShiftLeft"], ["KeyW", "KeyA"]]) for (const y of [-0.4, 0, 0.4]) { start(); data.qpos[1] = y; hold("KeyW"); step(sec(1.5)); hold(...k); step(sec(4)); falls += ctl.falls; n++; } out.falls = `${falls} in ${n} crossings`;
} else if (mode === "getup") {
  let ok = 0; const N = 8, T = []; for (let k = 0; k < N; k++) { start(); step(sec(1)); const a = k * 0.785; for (let i = 0; i < sec(0.25); i++) { const q0 = ctl.mission.step.bind(ctl.mission); ctl.mission.step = (d, h) => { q0(d, h); d.xfrc_applied[torso * 6] = 420 * Math.cos(a); d.xfrc_applied[torso * 6 + 1] = 420 * Math.sin(a); }; step(); delete ctl.mission.step; } let t = 0, zmin = 9, jumpz = 0, zp = data.qpos[2]; for (; t < 12; t += 0.02) { step(sec(0.02)); jumpz = Math.max(jumpz, Math.abs(data.qpos[2] - zp)); zp = data.qpos[2]; zmin = Math.min(zmin, zp); if (ctl.falls && t > 1 && data.qpos[2] > 0.72 && ctl.mode !== "down") break; } step(sec(3)); if (data.qpos[2] > 0.7 && ctl.falls === 1) ok++; T.push([+t.toFixed(1), +zmin.toFixed(2), +jumpz.toFixed(3), ctl.falls]); } out.stood_up = `${ok}/${N}`; out.runs = T;
}
console.log(`${mode}${seed ? " #" + seed : ""} ${path ? "OLD" : "new"} ${JSON.stringify(out)}`); process.exit(0);
