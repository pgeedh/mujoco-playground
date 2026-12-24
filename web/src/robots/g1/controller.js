// Unitree G1 humanoid with a real pretrained walking policy.
// Walking: the locomotion policy from unitree_rl_gym (LSTM, converted from TorchScript to ONNX, see
// scripts/g1/export_policy.py), evaluated synchronously at 50 Hz of simulated time (policy.js). It is not retrained here;
// everything else is model-based control around it:
//   commands.js  keyboard / gamepad -> ramped, velocity-corrected policy command, heading hold, push recovery
//   balance.js   quiet standing on ankle and hip torques (no stepping in place), also used for the jump
//   body.js      arm swing, trunk lean, breathing, relaxed hands
// After a fall there is no learned get-up skill, so an external support wrench (like a gantry hoist) lifts the robot
// gradually to its feet: assisted, but physical, with no teleport.
// The mission (nuclear.js) plugs in through `this.mission`: it is stepped with the physics, updated
// every frame and supplies the benchmark metrics.
import { PlantMission } from "./nuclear.js";
import { WalkPolicy } from "./policy.js";
import { CommandShaper, readInput } from "./commands.js";
import { Stander, bodyState } from "./balance.js";
import { UpperBody } from "./body.js";

const CFG = {
  kpsLeg: [100, 100, 100, 150, 40, 40, 100, 100, 100, 150, 40, 40],
  kdsLeg: [2, 2, 2, 4, 2, 2, 2, 2, 2, 4, 2, 2],
  legDefaultAngles: [-0.1, 0.0, 0.0, 0.3, -0.2, 0.0, -0.1, 0.0, 0.0, 0.3, -0.2, 0.0],
  angVelScale: 0.25,
  dofPosScale: 1.0,
  dofVelScale: 0.05,
  actionScale: 0.25,
  cmdScale: [2.0, 2.0, 0.25],
  numActions: 12,
  numObs: 47,
  controlDecimation: 10, // policy runs at simDt*10 = 50 Hz
  period: 0.8,
};

const FALL_HEIGHT = 0.45, FALL_UP = 0.45, FALL_DELAY = 0.35;      // pelvis height (m), cos(tilt), seconds
const TORQUE_LIMIT = [88, 139, 88, 139, 50, 50];                    // Nm, hip pitch/roll/yaw, knee, ankle pitch/roll
const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

function quatToGravity(qw, qx, qy, qz) {
  return [
    2 * (-qz * qx + qw * qy),
    -2 * (qz * qy + qw * qx),
    1 - 2 * (qw * qw + qz * qz),
  ];
}

// Jump tuning (from a parameter sweep, see bench_controller.mjs jump): extension stroke (rad), its duration (s), backward trunk
// bias (rad), centre-of-pressure bias (m) and tuck in flight (rad). Chosen for landing in place, not for height.
const JP = [0.5, 0.1, 0.45, -0.12, 0.1];
export class G1Controller {
  constructor() {
    this.policy = null;
    this.ready = false;
    this.prevAction = new Float32Array(CFG.numActions);
    this.targetDofPos = Float32Array.from(CFG.legDefaultAngles);

    this.stepCounter = 0;
    this.cmd = [0, 0, 0];
    this.keys = {};

    this.shaper = new CommandShaper(); this.stander = new Stander(); this.body = new UpperBody(); this.b = {};
    // switches for ablation tests (scripts/g1/bench_controller.mjs)
    this.features = { stand: true, push: true, pushGain: 1.0, arms: 1 };
    this._resetMotion();
    this.fallTimer = 0;
    this.falls = 0;
    this.anyInput = false;
    this.mission = new PlantMission();

    window.addEventListener("keydown", (e) => {
      this.keys[e.code] = true;
      if (["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE", "Space"].includes(e.code)) this.anyInput = true;
    });
    window.addEventListener("keyup", (e) => { this.keys[e.code] = false; });
    window.addEventListener("blur", () => { this.keys = Object.assign(this.keys, Object.fromEntries(Object.keys(this.keys).map((k) => [k, false]))); });
  }

  async load() {
    const r = await fetch(new URL("../../../assets/policy/g1_walk_policy.onnx", import.meta.url).href);
    this.policy = new WalkPolicy(await r.arrayBuffer());
    await this.mission.load();
    this.ready = true;
  }

  /** Resolve body/joint addresses once the model is loaded. */
  bindModel(model, mujoco, ctx) {
    this.model = model;
    this.mujoco = mujoco;
    // The robot comes first in qpos/qvel (free joint + one hinge per actuator); loose objects follow.
    this.robotNq = 7 + model.nu; this.robotNv = 6 + model.nu;
    const id = (n) => mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_BODY.value, n);
    this.ids = { pelvis: id("pelvis"), torso: id("torso_link"), lfoot: id("left_ankle_roll_link"), rfoot: id("right_ankle_roll_link") };
    this.mass = model.body_subtreemass[this.ids.pelvis];
    this.mission.bind(model, mujoco, ctx, this);
  }

  /** Internal motion state, back to "just switched on". */
  _resetMotion() {
    this.mode = "walk"; this.modeT = 0; this.blend = 1; this.brace = 0; this.jump = null; this.jumps = 0; this.assist = 0; this._jumpHeld = false;
    this.legs = new Float64Array(12); this.shaper.reset(); this.stander.exit(); this.body.reset(); this.input = { x: 0, y: 0, w: 0 };
  }
  _restartPolicy() { this.policy.reset(); this.prevAction.fill(0); this.stepCounter = 0; for (let i = 0; i < 12; i++) this.targetDofPos[i] = CFG.legDefaultAngles[i]; }

  /** 50 Hz: read the player, shape the command, decide between stepping and standing, run the policy. */
  _tick(data, dt) {
    const f = this.features, b = bodyState(data, this.ids, this.mass, this.b), inp = this.input = readInput(this.keys); if (inp.pad) this.anyInput = true;
    if (inp.jump && !this._jumpHeld && !this.jump && this.mode !== "down") this.jump = { phase: "wait", t: 0 }; this._jumpHeld = inp.jump;
    const want = this.jump ? { x: 0, y: 0, w: 0 } : inp;
    this.cmd = this.shaper.step(want, b, dt, f).slice();
    if (this.mode === "walk") {
      if (this.shaper.idle > 0 || (this.jump && this.shaper.ref.every((v) => Math.abs(v) < 0.01))) { if (f.stand && this.shaper.idle > 0.25 && this.modeT > 0.8 && this.stander.ready(b)) { this.mode = "stand"; this.modeT = 0; this.stander.enter(data, this.legs); } }
      this._runPolicy(data);
    } else if (this.mode === "stand" && !(this.jump && this.jump.phase !== "wait")) {
      if (this.shaper.idle === 0 || this.stander.lost(b)) this._toWalk();
    }
    this.brace += ((this.mode === "down" ? 0.3 : Math.min(1, this.shaper.push * 1.6 + (this.jump && this.jump.phase !== "wait" ? 0.45 : 0))) - this.brace) * 0.2;
  }
  _toWalk() { this.mode = "walk"; this.modeT = 0; this.blend = 0; this.stander.exit(); this._restartPolicy(); this.from = Array.from(this.legs); }

  _buildObs(data) {
    const obs = new Float32Array(CFG.numObs);
    const qw = data.qpos[3], qx = data.qpos[4], qy = data.qpos[5], qz = data.qpos[6];
    const gravity = quatToGravity(qw, qx, qy, qz);
    const omega = [data.qvel[3] * CFG.angVelScale, data.qvel[4] * CFG.angVelScale, data.qvel[5] * CFG.angVelScale];

    obs[0] = omega[0]; obs[1] = omega[1]; obs[2] = omega[2];
    obs[3] = gravity[0]; obs[4] = gravity[1]; obs[5] = gravity[2];
    obs[6] = this.cmd[0] * CFG.cmdScale[0];
    obs[7] = this.cmd[1] * CFG.cmdScale[1];
    obs[8] = this.cmd[2] * CFG.cmdScale[2];
    for (let i = 0; i < 12; i++) {
      obs[9 + i] = (data.qpos[7 + i] - CFG.legDefaultAngles[i]) * CFG.dofPosScale;
      obs[21 + i] = data.qvel[6 + i] * CFG.dofVelScale;
      obs[33 + i] = this.prevAction[i];
    }
    const period = CFG.period;
    const count = this.stepCounter * this.model.opt.timestep;
    const phase = (count % period) / period;
    obs[45] = Math.sin(2 * Math.PI * phase);
    obs[46] = Math.cos(2 * Math.PI * phase);
    return obs;
  }

  _runPolicy(data) {
    const act = this.policy.run(this._buildObs(data));
    for (let i = 0; i < CFG.numActions; i++) { this.prevAction[i] = act[i]; this.targetDofPos[i] = act[i] * CFG.actionScale + CFG.legDefaultAngles[i]; }
  }

  /** Jump from quiet standing: smooth crouch, extension, tucked flight, compliant landing. Scripted, not learned. */
  _jumpStep(data, dt) {
    const j = this.jump, b = this.b, st = this.stander; j.t += dt; const next = (p) => { j.phase = p; j.t = 0; }; let o = { crouch: 0 };
    const air = Math.min(b.zl, b.zr) > 0.06;
    if (j.phase === "wait") { if (this.mode === "stand" && ((st.t > 0.35 && Math.hypot(b.vx, b.vy) < 0.06 && Math.abs(b.wp) < 0.3) || st.t > 0.9)) next("crouch"); else if (j.t > 2.5) this.jump = null; return null; }
    if (j.phase === "crouch") { o.crouch = 0.42 * smooth(j.t / 0.38); o.lean = JP[3] * smooth(j.t / 0.3); if (j.t > 0.42) next("extend"); }
    else if (j.phase === "extend") { o.crouch = 0.42 - JP[0] * smooth(j.t / JP[1]); o.lean = JP[3]; o.push = 1; o.back = JP[2]; if (air || j.t > 0.24) next("flight"); }
    else if (j.phase === "flight") { o.crouch = JP[4] * smooth(j.t / 0.12); o.air = true; if (j.t > 0.08 && Math.min(b.zl, b.zr) < 0.045) { next("land"); this.jumps++; } }
    else if (j.phase === "land") { o.crouch = j.t < 0.16 ? JP[4] + (0.34 - JP[4]) * smooth(j.t / 0.16) : 0.34 * (1 - smooth((j.t - 0.16) / 0.6)); if (j.t > 0.8) this.jump = null; if (st.lost(b) && j.t > 0.12) { this.jump = null; this._toWalk(); return null; } }
    return o;
  }

  /** Fall handling. The robot goes compliant, then a limited support wrench at the pelvis raises it over about 3 s while
   * its own joints fold back into a stance; the support fades out once it carries itself. */
  _checkFall(data, dt) {
    const up = this.b.up ?? 1; this.fallTimer = this.mode !== "down" && (data.qpos[2] < FALL_HEIGHT || up < FALL_UP) ? this.fallTimer + dt : 0;
    if (this.fallTimer > FALL_DELAY) { this.fallTimer = 0; this.falls++; this.mode = "down"; this.modeT = 0; this.jump = null; this.stander.exit(); this.down = { z: data.qpos[2], lift: 0, done: 0 }; console.log("[fall] assisted stand-up"); }
  }
  _standUp(data, dt) {
    const d = this.down, q = data.qpos, v = data.qvel, W = this.mass * 9.81, t = this.modeT, b = this.b, stiff = smooth((t - 0.5) / 1.2), tuck = 0.55 * (1 - smooth((t - 2.0) / 1.6));
    for (let i = 0; i < 12; i++) { const j = i % 6, tg = CFG.legDefaultAngles[i] + (j === 0 ? -tuck : j === 3 ? 2 * tuck : j === 4 ? -tuck : 0), L = TORQUE_LIMIT[j]; this.legs[i] = Math.max(-L, Math.min(L, stiff * CFG.kpsLeg[i] * (tg - q[7 + i]) - (1.5 + 2 * stiff) * v[6 + i])); }
    if (t < 0.6) return;
    const goal = d.z + (0.77 - d.z) * smooth((t - 0.6) / 2.8), qw = q[3], qx = q[4], qy = q[5], qz = q[6], F = data.xfrc_applied, P = this.ids.pelvis * 6;
    if (q[2] > 0.72 && b.up > 0.97 && t > 3.2) d.done += dt; const k = 1 - smooth(d.done / 0.9); this.assist = k;
    const clip = (x, m) => Math.max(-m, Math.min(m, x)) * k, zx = 2 * (qx * qz + qw * qy), zy = 2 * (qy * qz - qw * qx);      // world direction of the pelvis z axis
    const wx = (1 - 2 * (qy * qy + qz * qz)) * v[3] + 2 * (qx * qy - qw * qz) * v[4] + 2 * (qx * qz + qw * qy) * v[5], wy = 2 * (qx * qy + qw * qz) * v[3] + (1 - 2 * (qx * qx + qz * qz)) * v[4] + 2 * (qy * qz - qw * qx) * v[5];
    const flip = b.up < -0.2 ? 1 : 0, n = Math.hypot(zx, zy) || 1, a = flip ? 1 / n : 1;                                   // upside down: full tipping torque
    F[P] += clip(-60 * v[0], 0.4 * W); F[P + 1] += clip(-60 * v[1], 0.4 * W); F[P + 2] += Math.max(0, clip(1500 * (goal - q[2]) - 220 * v[2] + 0.75 * W, 1.25 * W));
    F[P + 3] += clip(110 * zy * a - 14 * wx, 90); F[P + 4] += clip(-110 * zx * a - 14 * wy, 90); F[P + 5] += clip(-6 * v[5], 20);
    // hand over to the standing balance controller while the support fades out
    if (d.done > 0.1 && !this.stander.active) this.stander.enter(data, this.legs);
    if (this.stander.active) this.stander.torques(data, b, dt, this.legs);
    if (d.done > 1.0 || t > 9) { this.assist = 0; this.shaper.reset(); this.shaper.heading = b.yaw; this.mode = "stand"; this.modeT = 0; if (!this.stander.active) this._toWalk(); }
  }

  /** Call once per physics substep (mj_step), before stepping. */
  beforeStep(data, dt) {
    if (this.mission.dead) {                        // dose limit exceeded: the robot goes limp
      data.ctrl.fill(0); this.mission.jets.apply(data); return;
    }
    this.modeT += dt; this.stepCounter++;
    if (this.stepCounter % CFG.controlDecimation === 0) this._tick(data, dt * CFG.controlDecimation); else bodyState(data, this.ids, this.mass, this.b);
    this._checkFall(data, dt);
    const jump = this.jump ? this._jumpStep(data, dt) : null, legs = this.legs;
    if (this.mode === "walk") {
      this.blend = Math.min(1, this.blend + dt / 0.12);
      for (let i = 0; i < 12; i++) { const L = TORQUE_LIMIT[i % 6], t = CFG.kpsLeg[i] * (this.targetDofPos[i] - data.qpos[7 + i]) - CFG.kdsLeg[i] * data.qvel[6 + i]; legs[i] = Math.max(-L, Math.min(L, this.blend < 1 ? this.from[i] + (t - this.from[i]) * this.blend : t)); }
    } else if (this.mode === "stand") this.stander.torques(data, this.b, dt, legs, jump || { shift: 0.007 * Math.sin(this.modeT * 0.8) * smooth(this.modeT / 3) });
    for (let i = 0; i < 12; i++) data.ctrl[i] = legs[i];
    const sh = this.shaper; this.body.apply(data, data.ctrl, dt, { speed: this.mode === "walk" ? sh.vel[0] : 0, turn: this.mode === "walk" ? sh.ref[2] : 0, accel: 0, brace: this.brace, gain: this.features.arms });
    this.mission.step(data, dt);
    if (this.mode === "down") { this._standUp(data, dt); for (let i = 0; i < 12; i++) data.ctrl[i] = legs[i]; }
  }

  /** Call once per rendered frame (not per physics substep). */
  update(data) {
    const now = performance.now(), dt = this._t ? Math.min(0.1, (now - this._t) / 1000) : 0.016; this._t = now;
    this.mission.update(data, dt);
  }

  dispose() { this.mission.dispose(); }

  // ---- benchmark interface (see core/bench.js) -------------------------------
  hasInput() { return this.anyInput; }

  /** Back to the start: robot at spawn, mission state cleared. */
  reset(data, seed) {
    data.qpos.set(this.model.qpos0.subarray(0, this.model.nq));
    data.qvel.fill(0); data.qacc_warmstart.fill(0); data.xfrc_applied.fill(0);   // same seed + same inputs = same run
    this.mujoco.mj_forward(this.model, data);
    this._restartPolicy(); this._resetMotion(); this.cmd = [0, 0, 0]; bodyState(data, this.ids, this.mass, this.b);
    if (this.features.stand) { this.mode = "stand"; this.stander.enter(data, this.legs); }
    this.fallTimer = 0; this.falls = 0; this.anyInput = false;
    this.mission.reset(data, seed);
  }

  isSuccess() { return this.mission.isSuccess(); }
  isFinished() { return this.mission.isFinished(); }
  isFailed() { return this.mission.isFailed(); }
  failReason() { return this.mission.failReason(); }
  getMetrics() { return this.mission.getMetrics(); }
  score(time, limit, success) { return this.mission.score(time, limit, success); }
}
