// Scripted operator for benchmarking and regression tests: looks at the tube positions and presses the same keys a player
// would (Tab, WASD, R/F, Space). Runs the physics directly, so a full mission takes a few seconds of wall time.
//   const { runMission } = await import("/src/robots/franka/autopilot.js"); await runMission(demo, { seed: 0 });
const RACK_CLEAR = 0.56, CARRY = 0.60;

export function* operator(ctl, data) {
  const site = (a) => [0, 1, 2].map((k) => data.site_xpos[a.sid * 3 + k]);
  const KEYS = [["KeyA", "KeyD"], ["KeyS", "KeyW"], ["KeyF", "KeyR"]];
  const release = () => { for (const p of KEYS) for (const k of p) ctl.keys[k] = false; };
  function* tap(code) { ctl.keys[code] = true; for (let i = 0; i < 12; i++) yield; ctl.keys[code] = false; for (let i = 0; i < 12; i++) yield; }
  function* wait(s) { for (let i = 0; i < s * 500; i++) yield; }
  function* go(goal, tol = 0.004, maxT = 8) {
    const a = ctl.arms[ctl.active];
    for (let i = 0; i < maxT * 500; i++) {
      const s = site(a); let done = true;
      for (let k = 0; k < 3; k++) {
        const e = goal[k] === null ? 0 : goal[k] - s[k];
        ctl.keys[KEYS[k][1]] = e > tol; ctl.keys[KEYS[k][0]] = e < -tol; if (Math.abs(e) > tol) done = false;
      }
      if (done) break;
      yield;
    }
    release(); yield* wait(0.12);
  }
  function* use(i) { if (ctl.active !== i) yield* tap("Tab"); }
  function* grip(on) { if (ctl.arms[ctl.active].closed !== on) yield* tap("Space"); yield* wait(0.4); }
  function* pick(t) { let p = ctl._pos(data, t.body); yield* go([p[0], p[1], RACK_CLEAR]); p = ctl._pos(data, t.body); yield* go([p[0], p[1], null], 0.003); yield* go([null, null, p[2] - 0.002], 0.003); yield* grip(true); yield* go([null, null, CARRY]); return ctl._pos(data, t.body)[2] > 0.5; }

  let slot = 0;
  for (let attempt = 0; attempt < 10 && ctl.secured.size + ctl.fallen.size < 4; attempt++) {
    const t = ctl.tubes.filter((q) => !ctl.secured.has(q.name) && !ctl.fallen.has(q.name)).sort((a, b) => ctl._pos(data, b.body)[0] - ctl._pos(data, a.body)[0])[0];
    if (ctl._pos(data, t.body)[0] < -0.2) {
      yield* use(0); if (!(yield* pick(t))) { yield* grip(false); continue; }
      yield* go([0, 0.14, null], 0.006); yield* go([null, null, 0.429], 0.003, 4); yield* grip(false); yield* go([null, null, CARRY]); yield* go([-0.42, null, null], 0.03);
    }
    yield* use(1); if (!(yield* pick(t))) { yield* grip(false); continue; }
    yield* go([0.6, 0.16 + [-0.03, 0.03, -0.028, 0.028][slot % 4], null], 0.005); yield* go([null, null, 0.505], 0.004, 4); yield* grip(false); yield* wait(0.3); slot++;
    yield* go([null, null, CARRY]);
  }
  yield* use(1); yield* grip(true); yield* go([0.6, -0.06, 0.52]); yield* go([null, null, 0.415], 0.003, 3); yield* wait(0.5); yield* go([null, null, 0.6]);
  yield* wait(4);
}

export function runMission(demo, { seed = 0, onStep = null, stopAt = Infinity } = {}) {
  const { model, data, mujoco, bench } = demo, ctl = demo.controller, dt = model.opt.timestep;
  demo.params.paused = true; bench.reset(seed); ctl.anyInput = true;
  let slip = 0, maxForce = 0, minCone = 0; const held = new Map(), t0 = performance.now();
  for (const _ of operator(ctl, data)) {
    ctl.beforeStep(data, dt); mujoco.mj_step(model, data); bench.step(dt); if (onStep) onStep(data);
    if (bench.state === "done" || bench.time >= stopAt) break;
    // Slip: motion of a lifted tube relative to the closed gripper that carries it.
    ctl.arms.forEach((a) => { const s = a.sid * 3; for (const t of ctl.tubes) {
      const p = ctl._pos(data, t.body), d = Math.hypot(p[0] - data.site_xpos[s], p[1] - data.site_xpos[s + 1], p[2] - data.site_xpos[s + 2]), key = a.p + t.name;
      maxForce = Math.max(maxForce, t.force);
      if (a.closed && p[2] > 0.47 && d < 0.05) { if (!held.has(key)) held.set(key, d); slip = Math.max(slip, Math.abs(d - held.get(key))); } else held.delete(key);
    } });
  }
  const r = bench.result();
  return { seed, success: r.success, score: r.score, time_s: r.time_s, spills: ctl.spills, secured: ctl.secured.size, lid: ctl.lid, bursts: ctl.tubes.filter((t) => t.burst).map((t) => t.hit), slip_mm: +(slip * 1000).toFixed(2), max_tube_force_N: +maxForce.toFixed(1), speedup: +(data.time ? r.time_s / ((performance.now() - t0) / 1000) : 0).toFixed(1) };
}
