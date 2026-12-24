// Mars sample-return mission driven with a Clearpath Husky (4-wheel skid steer).
// The rover localises itself with SLAM (front lidar + wheel odometry + scan matching, see slam.js),
// so the map you navigate by is the one it builds, and its position estimate can drift.
// Wheel forces come from a soil model (terramechanics.js), wind and sunlight from weather.js; MuJoCo integrates everything
// and handles the rocks, chassis and lander contacts. Looks live in visuals.js.
// Mission: reach the survey beacon, collect the sample at the marked site, return to the lander.
import { makeRng } from "../../core/bench.js";
import { sceneFile } from "../../core/sceneLoader.js";
import { Minimap } from "./minimap.js";
import { SlamSystem, makeWorld } from "./slam.js";
import { Terramechanics } from "./terramechanics.js";
import { Weather } from "./weather.js";

const WHEEL_R = 0.1651, TRACK = 0.555, BASE_Z = 0.1323;
const V_MAX = 1.0, W_MAX = 1.4, ACCEL = 0.9, ALPHA = 2.5;            // Husky tops out around 1 m/s
const REACH = 3.2, HOME_REACH = 4.0, SAMPLE_REACH = 3.0, COLLECT_TIME = 3.0;
const P_CORE = 20, E_CAP = 32000;                                      // W electronics + lidar, J usable battery pack
const HEATER = 0.22, T_KEEP = -12;                                     // W/K survival heater conductance, deg C battery set point
const KT = 2.8, R_MOTOR = 0.35, REGEN = 0.35;                          // N m per A at the wheel, ohm, share of braking power recovered
const CONTROL_KEYS = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "KeyE"];

export class MarsController {
  constructor() {
    this.ready = false; this.keys = {}; this.anyInput = false;
    this.map = new Minimap();
    window.addEventListener("keydown", (e) => { if (CONTROL_KEYS.includes(e.code)) { this.keys[e.code] = true; if (e.code !== "KeyE") this.anyInput = true; } });
    window.addEventListener("keyup", (e) => { this.keys[e.code] = false; });
  }

  bindModel(model, mujoco, ctx) {
    this.model = model; this.mujoco = mujoco; this.ctx = ctx;
    const T = mujoco.mjtObj, id = (t, n) => mujoco.mj_name2id(model, t, n);
    this.body = id(T.mjOBJ_BODY.value, "husky");
    this.jadr = model.jnt_qposadr[model.body_jntadr[this.body]];
    this.dadr = model.jnt_dofadr[model.body_jntadr[this.body]];
    this.acts = ["a_fl", "a_fr", "a_rl", "a_rr"].map((n) => id(T.mjOBJ_ACTUATOR.value, n));
    this.wheelDof = ["wj_fl", "wj_fr", "wj_rl", "wj_rr"].map((n) => model.jnt_dofadr[id(T.mjOBJ_JOINT.value, n)]);
    const mocap = (n) => model.body_mocapid[id(T.mjOBJ_BODY.value, n)];
    this.mc = { alpha: mocap("beacon_alpha"), sample: mocap("beacon_sample"), home: mocap("beacon_home"), item: mocap("sample") };
    const nm = (i) => id(T.mjOBJ_BODY.value, i);
    this.wheelBody = ["wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr"].map(nm);
    this.rockBody = []; for (let i = 0, b; (b = nm(`rockb${i}`)) >= 0; i++) this.rockBody.push(b);
  }

  async load() {
    const bin = (f) => sceneFile("rover_mars", f);
    this.mission = JSON.parse(new TextDecoder().decode(await bin("mission.json")));
    const m = this.mission, [hf, soil] = await Promise.all([bin(m.heightmap), bin(m.soil)]), n = m.n;
    this.heightData = new Float32Array(hf, 8); this.heights = [...Array(n)].map((_, i) => this.heightData.subarray(i * n, (i + 1) * n));   // the file MuJoCo collides with
    this.soilData = new Uint8Array(soil);
    this.soilAt = (x, y) => {
      const S = m.soil_n, R = m.half_extent, fx = Math.min(S - 1.001, Math.max(0, ((x + R) / (2 * R)) * S - 0.5)), fy = Math.min(S - 1.001, Math.max(0, ((y + R) / (2 * R)) * S - 0.5));
      const j = Math.floor(fx), i = Math.floor(fy), tx = fx - j, ty = fy - i, d = this.soilData, k = (i * S + j) * 2, o = S * 2;
      const f = (c) => ((d[k + c] * (1 - tx) + d[k + 2 + c] * tx) * (1 - ty) + (d[k + o + c] * (1 - tx) + d[k + o + 2 + c] * tx) * ty) / 255;
      return [f(0), f(1)];
    };
    this.terra = new Terramechanics({ ground: (x, y) => this._ground(x, y), soilAt: this.soilAt, half: m.half_extent });
    const lz = this._ground(m.lander[0], m.lander[1]);
    this.world = makeWorld((x, y) => this._ground(x, y), m.rocks.map((r) => ({ ...r, planes: m.archetypes[r.a] })), m.half_extent,
      [90, 210, 330].map((a) => ({ x: m.lander[0] + 1.27 * Math.cos(a / 57.2958), y: m.lander[1] + 1.27 * Math.sin(a / 57.2958), hx: 0.08, hy: 0.08, z0: lz, z1: lz + 1 })));
    this.ready = true;
  }

  hasInput() { return this.anyInput; }

  _ground(x, y) {            // bilinear terrain height (same data MuJoCo collides with)
    const heights = this.heights, R = this.mission.half_extent, n = heights.length;
    const fx = Math.min(n - 1.001, Math.max(0, (x + R) / (2 * R) * (n - 1)));
    const fy = Math.min(n - 1.001, Math.max(0, (y + R) / (2 * R) * (n - 1)));
    const j = Math.floor(fx), i = Math.floor(fy), tx = fx - j, ty = fy - i;
    return heights[i][j] * (1 - tx) * (1 - ty) + heights[i][j + 1] * tx * (1 - ty) + heights[i + 1][j] * (1 - tx) * ty + heights[i + 1][j + 1] * tx * ty;
  }

  dispose() { this.map.hide(); }

  reset(data, seed) {
    const m = this.mission, rng = makeRng(seed * 104729 + 7);
    this.sampleIdx = ((seed % 4) + 4) % 4;
    this.sample = m.samples[this.sampleIdx];
    this.home = [m.lander[0] + 4, m.lander[1]];
    const place = (mc, x, y, dz) => { data.mocap_pos[mc * 3] = x; data.mocap_pos[mc * 3 + 1] = y; data.mocap_pos[mc * 3 + 2] = this._ground(x, y) + dz; };
    place(this.mc.alpha, m.alpha[0], m.alpha[1], 0);
    place(this.mc.sample, this.sample[0], this.sample[1], 0);
    place(this.mc.item, this.sample[0], this.sample[1], 0.2);
    place(this.mc.home, this.home[0], this.home[1], 0);
    const yaw = Math.atan2(m.alpha[1] - m.start[1], m.alpha[0] - m.start[0]) + (rng() - 0.5) * 0.4;
    data.qpos.set(this.model.qpos0.subarray(0, this.model.nq)); data.qvel.fill(0); data.xfrc_applied.fill(0);      // loose rocks back in place
    this.terra.reset(); this.weather = new Weather(seed, m.half_extent); this.resets = (this.resets || 0) + 1;
    if (this.ctx) this.ctx._chasePos = null;                                                                        // chase camera starts behind the rover
    this._setPose(data, m.start[0], m.start[1], yaw);
    this.v = 0; this.w = 0; this.step = 0; this.anyInput = false;
    this.phase = 0; this.collect = 0; this.hasSample = false;
    this.bumps = 0; this._clearT = 9; this.rollovers = 0; this._flipT = 0; this.dist = 0; this._last = null;
    this.energy = E_CAP; this.dead = false; this.slip = 0; this.pitch = 0; this.roll = 0; this.sink = 0; this.soil = [0, 0]; this.amps = 0; this.solarW = 0; this.loadW = P_CORE; this.speed = 0;
    this.mujoco.mj_forward(this.model, data);
    const p = this._pose(data);
    this.slam = new SlamSystem({ world: this.world, half: m.half_extent, seed: seed + 1 });
    this.slam.reset({ x: p.x, y: p.y, yaw: p.yaw, z: p.z });
    this.trailEst = []; this.trailOdo = []; this.trailTruth = []; this._trailT = 0;
    this.map.show(this.mission, this.heights);
  }

  _setPose(data, x, y, yaw) {
    const a = this.jadr;
    data.qpos[a] = x; data.qpos[a + 1] = y; data.qpos[a + 2] = this._ground(x, y) + BASE_Z + 0.03;
    data.qpos[a + 3] = Math.cos(yaw / 2); data.qpos[a + 4] = 0; data.qpos[a + 5] = 0; data.qpos[a + 6] = Math.sin(yaw / 2);
    for (let i = 0; i < 6; i++) data.qvel[this.dadr + i] = 0;
  }

  _pose(data) {
    const b = this.body, x = data.xpos[b * 3], y = data.xpos[b * 3 + 1];
    return { x, y, z: data.xpos[b * 3 + 2], yaw: Math.atan2(data.xmat[b * 9 + 3], data.xmat[b * 9]), up: data.xmat[b * 9 + 8] };
  }

  /** Soil, wind and dust-devil forces for this physics step (xfrc_applied is rewritten every step). */
  _terrainForces(data, dt) {
    // Kinematics straight from qpos: xpos is one step old, which would act as negative damping on the soil springs.
    const q = data.qpos, qv = data.qvel, a = this.jadr, d = this.dadr, w = q[a + 3], x = q[a + 4], y = q[a + 5], z = q[a + 6];
    const m = [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), 2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), 2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)];
    const lx = qv[d + 3], ly = qv[d + 4], lz = qv[d + 5], om = [m[0] * lx + m[1] * ly + m[2] * lz, m[3] * lx + m[4] * ly + m[5] * lz, m[6] * lx + m[7] * ly + m[8] * lz];
    this._om = this.wheelDof.map((k) => qv[k]);
    const ws = this.terra.step(dt, [q[a], q[a + 1], q[a + 2]], m, [qv[d], qv[d + 1], qv[d + 2]], om, this._om);
    const xf = data.xfrc_applied;
    ws.forEach((W, i) => { const o = this.wheelBody[i] * 6; for (let k = 0; k < 3; k++) { xf[o + k] = W.force[k]; xf[o + 3 + k] = W.torque[k]; } });
    const air = this.weather.drag(q[a], q[a + 1], qv[d], qv[d + 1]), o = this.body * 6; this.airForce = air;
    xf[o] = air[0]; xf[o + 1] = air[1]; xf[o + 2] = 0; xf[o + 3] = -0.12 * air[1]; xf[o + 4] = 0.12 * air[0]; xf[o + 5] = 0;      // centre of pressure 12 cm up
  }

  /** Positions of rocks that were pushed, so the lidar and SLAM see them where they are. */
  _trackRocks(data) {
    let moved = false;
    this.world.rocks.forEach((r, i) => {
      if (!r.dyn) return; const b = this.rockBody[i] * 3, p = data.xpos;
      if (Math.abs(p[b] - r.p[0]) + Math.abs(p[b + 1] - r.p[1]) + Math.abs(p[b + 2] - r.p[2]) > 0.02) { moved = true; r.p = [p[b], p[b + 1], p[b + 2]]; const k = this.rockBody[i] * 4; r.q = [...data.xquat.slice(k, k + 4)]; }
    });
    if (moved) this.world.index();
  }

  beforeStep(data, dt) {
    const k = this.keys;
    const fwd = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0);
    const turn = (k.KeyA || k.ArrowLeft ? 1 : 0) - (k.KeyD || k.ArrowRight ? 1 : 0);
    const vT = this.dead || k.Space ? 0 : fwd * V_MAX, wT = this.dead ? 0 : turn * W_MAX;
    const slew = (cur, tgt, rate) => cur + Math.max(-rate * dt, Math.min(rate * dt, tgt - cur));
    this.v = slew(this.v, vT, ACCEL * (vT === 0 ? 2 : 1)); this.w = slew(this.w, wT, ALPHA);
    const wl = (this.v - this.w * TRACK / 2) / WHEEL_R, wr = (this.v + this.w * TRACK / 2) / WHEEL_R;
    data.ctrl[this.acts[0]] = data.ctrl[this.acts[2]] = wl;
    data.ctrl[this.acts[1]] = data.ctrl[this.acts[3]] = wr;

    this._terrainForces(data, dt);

    if (this.step++ % 10 !== 0) return;
    const tick = dt * 10, p = this._pose(data);
    if (this._last) this.dist += Math.hypot(p.x - this._last[0], p.y - this._last[1]);
    this._last = [p.x, p.y];
    // Telemetry from the physics state.
    const vw = (i) => data.qvel[this.wheelDof[i]];
    const wLeft = (vw(0) + vw(2)) / 2, wRight = (vw(1) + vw(3)) / 2;
    const b = this.body, cy = Math.cos(p.yaw), sy = Math.sin(p.yaw);
    const vFwd = data.qvel[this.dadr] * cy + data.qvel[this.dadr + 1] * sy;
    const vWheel = (WHEEL_R * (wLeft + wRight)) / 2;
    this.speed = Math.abs(vFwd);
    this.weather.step(tick); this._trackRocks(data);
    this.sink = Math.max(...this.terra.wheels.map((w) => w.z)); this.soil = this.terra.wheels[0].soil;
    this.slip = Math.abs(vWheel) > 0.25 ? Math.max(0, Math.min(1, 1 - Math.abs(vFwd) / Math.abs(vWheel))) : 0;
    this.pitch = Math.asin(Math.max(-1, Math.min(1, data.xmat[b * 9 + 6]))); this.roll = Math.asin(Math.max(-1, Math.min(1, data.xmat[b * 9 + 7])));
    // Power: electronics, survival heater against the cold, drive motors (shaft power + copper loss), minus deck solar.
    let drive = 0, amps = 0;
    for (let i = 0; i < 4; i++) {
      const tau = data.actuator_force[this.acts[i]], shaft = tau * vw(i), I = Math.abs(tau) / KT; amps += I;
      drive += (shaft > 0 ? shaft / 0.8 : shaft * REGEN) + I * I * R_MOTOR;
    }
    this.amps = amps; this.solarW = this.weather.solar([data.xmat[b * 9 + 2], data.xmat[b * 9 + 5], data.xmat[b * 9 + 8]]);
    this.loadW = P_CORE + HEATER * Math.max(0, T_KEEP - this.weather.temperature) + Math.max(-15, drive);
    this.energy = Math.max(0, Math.min(E_CAP, this.energy + (this.solarW - this.loadW) * tick));
    if (this.energy <= 0) this.dead = true;
    // SLAM: wheel odometry from the encoders, lidar scans from the true pose.
    const gx = data.qvel[this.dadr + 3], gy = data.qvel[this.dadr + 4], gz = data.qvel[this.dadr + 5];    // body-frame gyro
    const yawRate = data.xmat[b * 9 + 6] * gx + data.xmat[b * 9 + 7] * gy + data.xmat[b * 9 + 8] * gz;
    this.slam.update(tick, { x: p.x, y: p.y, z: p.z, yaw: p.yaw }, wLeft, wRight, { v: vFwd, w: yawRate });
    // Collisions with boulders (rising edge of the bump sensor).
    const hit = data.sensordata[0] > 40;
    if (hit && this._clearT > 1) this.bumps++;             // scraping along one rock is one hit
    this._clearT = hit ? 0 : this._clearT + tick;
    // Rollover: upside down or on its side for 2 s -> set upright where it is.
    this._flipT = p.up < 0.3 ? this._flipT + tick : 0;
    if (this._flipT > 2) { this.rollovers++; this._flipT = 0; this._setPose(data, p.x, p.y, p.yaw); }
    this._missionStep(data, p, tick);
    this._trailT += tick;
    if (this._trailT > 0.5) {
      this._trailT = 0;
      this.trailEst.push([this.slam.est.x, this.slam.est.y]); this.trailOdo.push([this.slam.odo.x, this.slam.odo.y]); this.trailTruth.push([p.x, p.y]);
      for (const t of [this.trailEst, this.trailOdo, this.trailTruth]) if (t.length > 500) t.shift();
    }
  }

  _dist(p, t) { return Math.hypot(p.x - t[0], p.y - t[1]); }

  _missionStep(data, p, tick) {
    const m = this.mission;
    if (this.phase === 0 && this._dist(p, m.alpha) < REACH) this.phase = 1;
    else if (this.phase === 1) {
      const near = this._dist(p, this.sample) < SAMPLE_REACH && Math.abs(this.v) < 0.3;
      if (near && this.keys.KeyE) this.collect += tick; else if (!this.keys.KeyE) this.collect = Math.max(0, this.collect - tick);
      if (this.collect >= COLLECT_TIME) { this.phase = 2; this.hasSample = true; data.mocap_pos[this.mc.item * 3 + 2] = -50; }
    } else if (this.phase === 2 && this._dist(p, this.home) < HOME_REACH) this.phase = 3;
  }

  update(data) {
    if (!this.sample || !this.slam) return;
    const p = this._pose(data), est = this.slam.est;
    const tgt = this._goal(p);
    const where = (t) => Math.hypot(est.x - t[0], est.y - t[1]);
    const msg = this.phase === 0 ? "Drive to the BLUE survey beacon"
      : this.phase === 1 ? (this._dist(p, this.sample) < SAMPLE_REACH ? "At the sample site: stop and hold E to collect" : "Drive to the GREEN sample site")
        : this.phase === 2 ? "Sample secured! Return to the YELLOW beacon at the lander" : "Mission complete";
    const el = document.getElementById("grab-status");
    if (el) {
      const bar = this.phase === 1 && this.collect > 0 ? ` · collecting ${Math.min(100, Math.round(this.collect / COLLECT_TIME * 100))}%` : "";
      const batt = Math.round(this.energy / E_CAP * 100);
      el.innerHTML = `<b>${msg}</b>${bar}<br>Speed ${this.speed.toFixed(1)} m/s · Battery ${batt}% · Slip ${Math.round(this.slip * 100)}% · Sinkage ${(this.sink * 100).toFixed(1)} cm · Tilt ${Math.round(Math.max(Math.abs(this.pitch), Math.abs(this.roll)) * 57.3)}°`
        + `<br>${this.soil[1] > 0.5 ? "Bedrock" : this.soil[0] > 0.5 ? "<b>Loose dune sand</b>" : "Crusted soil"} · Motors ${this.amps.toFixed(1)} A · Power ${Math.round(this.solarW)} W solar / ${Math.round(this.loadW)} W load · Wind ${Math.round(Math.hypot(...this.weather.air(p.x, p.y)))} m/s · ${Math.round(this.weather.temperature)} °C`
        + `<br>Goal ${where(tgt).toFixed(0)} m (by SLAM) · position error: SLAM ${this.slam.errSlam.toFixed(1)} m vs odometry ${this.slam.errOdo.toFixed(1)} m`;
    }
    const marks = [
      { x: this.mission.lander[0], y: this.mission.lander[1], color: "#E8E8F0", shape: "square", label: "Lander" },
      { x: this.mission.alpha[0], y: this.mission.alpha[1], color: "#3399FF", label: "Survey", done: this.phase > 0 },
      { x: this.sample[0], y: this.sample[1], color: "#33FFAA", label: "Sample", done: this.hasSample },
      { x: this.home[0], y: this.home[1], color: "#FFD633", label: "Home", done: this.phase >= 3 },
    ];
    this.map.draw(marks, { grid: this.slam.grid, est, truth: p, trailEst: this.trailEst, trailOdo: this.trailOdo, trailTruth: this.trailTruth }, `Phase ${Math.min(this.phase + 1, 3)}/3`);
  }

  _goal(p) { return this.phase === 0 ? this.mission.alpha : this.phase === 1 ? this.sample : this.phase === 2 ? this.home : [p.x, p.y]; }

  /** Chase camera hook used by main.js. */
  chaseTarget(data) { const p = this._pose(data); return { x: p.x, y: p.y, z: p.z, yaw: p.yaw }; }

  isSuccess() { return this.phase >= 3; }
  isFailed() { return this.dead; }
  failReason() { return "battery depleted"; }
  getMetrics() {
    return { "mission phase": `${Math.min(this.phase, 3)}/3`, battery: `${Math.round(this.energy / E_CAP * 100)}%`, "boulder hits": this.bumps, rollovers: this.rollovers,
      "SLAM error (m)": this.slam ? this.slam.rmsSlam.toFixed(2) : "0", "odometry error (m)": this.slam ? this.slam.rmsOdo.toFixed(2) : "0" };
  }
  score(time, limit, success) {
    let s = 30 * Math.min(this.phase, 3);
    if (success) s += 10 * Math.max(0, 1 - time / limit);
    return Math.max(0, Math.min(100, s - 2 * this.bumps - 5 * this.rollovers));
  }
}
