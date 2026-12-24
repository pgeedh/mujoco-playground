// "Reactor 3 leak": the G1 walks the plant with a dosimeter, finds the radioactive leaks among
// several steaming pipe couplings, tags them with flags (F) and reports at the control terminal
// (Enter) before its electronics take too much dose. Pure mission logic and physics loads: everything you see is in visuals.js.
import { makeRng } from "../../core/bench.js";
import { RadiationField, Dosimeter } from "./radiation.js";
import { SteamJets } from "./steam.js";
import { PlantMap } from "./plantMap.js";

const N_REAL = 3, MAX_TAGS = 3;
const SENSOR_Z = 0.8;                      // dosimeter height on the torso (m)

export class PlantMission {
  constructor() {
    this.map = new PlantMap();
    this._prev = {}; this.keys = null;
  }

  async load() { this.cfg = await (await fetch("./assets/scenes/g1_plant/plant_mission.json")).json(); }

  bind(model, mujoco, ctx, ctl) {
    this.model = model; this.mujoco = mujoco; this.ctx = ctx; this.ctl = ctl; this.keys = ctl.keys;
    const id = (n) => mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_BODY.value, n);
    this.bodyId = id; this.torso = id("torso_link");
    this.jetBodies = [{ id: this.torso, area: 0.12 }, { id: id("pelvis"), area: 0.05 }, { id: id("left_knee_link"), area: 0.035 }, { id: id("right_knee_link"), area: 0.035 },
      ...this._propBodies()];
  }
  _propBodies() { return this.cfg ? this.cfg.props.map((p) => ({ id: this.bodyId(p.name), area: { cone: 0.06, drum: 0.5, toolbox: 0.07 }[p.kind] })) : []; }
  dispose() { this.map.hide(); }

  reset(data, seed) {
    this.field = new RadiationField(this.cfg);
    const rng = makeRng(seed * 2654435 + 11);
    const order = this.cfg.candidates.map((c, i) => [rng(), i]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    const real = new Set(order.slice(0, N_REAL));
    this.sources = this.cfg.candidates.filter((_, i) => real.has(i)).map((c) => ({ ...c, A: 1500 + rng() * 1000, found: false }));
    this.field.setSources(this.sources);
    this.meter = new Dosimeter(makeRng(seed * 31 + 5)); this.reading = this.field.bg;
    if (this.jetBodies.length === 4) this.jetBodies.push(...this._propBodies());
    this.jets = new SteamJets(this.cfg.candidates, this.cfg.jet_thrust, this.jetBodies); this.jets.robotCount = 4;
    this.tags = []; this.trail = []; this._trailAt = null;
    this.absorbed = 0; this.doseRate = this.field.bg; this.peak = this.doseRate; this.dead = false;
    this.finished = false; this.success = false; this.found = 0; this.reveal = null; this.msg = "";
    this.clock = 0; this._frame = 0;
    this.map.show(this.cfg);
  }

  _pose(data) {
    const x = data.qpos[0], y = data.qpos[1], qw = data.qpos[3], qz = data.qpos[6], qx = data.qpos[4], qy = data.qpos[5];
    return { x, y, yaw: Math.atan2(2 * (qw * qz + qx * qy), 1 - 2 * (qy * qy + qz * qz)) };
  }
  _edge(code) { const d = !!this.keys[code], e = d && !this._prev[code]; this._prev[code] = d; return e; }

  /** Per physics step. */
  step(data, dt) {
    this.jets.apply(data);
    if (this.finished || this.dead) return;
    const p = this._pose(data), r = this.field.doseRate(p.x, p.y, SENSOR_Z);
    this.doseRate = r; this.peak = Math.max(this.peak, r); this.reading = this.meter.step(r, dt);   // the gauge shows counts, the electronics take the true dose
    this.absorbed += (r * dt) / 3600;
    if (this.absorbed >= this.cfg.budget_gy) { this.dead = true; this.msg = "Dose limit exceeded: the robot's electronics have failed."; }
    this.clock += dt;
  }

  /** Per rendered frame: keys, map, HUD. */
  update(data, dtSec = 0.016) {
    if (!this.cfg || !this.sources) return;
    const p = this._pose(data);
    if (!this.finished && !this.dead) {
      if (this._edge("KeyF") && this.tags.length < MAX_TAGS) { this.tags.push({ x: p.x, y: p.y, dose: this.reading, yaw: p.yaw }); }
      if (this._edge("KeyG") && this.tags.length) this.tags.pop();
      if (this._edge("Enter") || this._edge("KeyR")) this._report(p);
    }
    // survey trail: one dot every 0.45 m painted with the dose rate measured there
    if (!this._trailAt || Math.hypot(p.x - this._trailAt[0], p.y - this._trailAt[1]) > 0.45) { this.trail.push([p.x, p.y, this.reading]); this._trailAt = [p.x, p.y]; if (this.trail.length > 700) this.trail.shift(); }
    this.map.draw({ x: p.x, y: p.y, yaw: p.yaw, trail: this.trail, tags: this.tags, revealed: this.reveal }, this.finished ? "Report filed" : `Leaks found: ${this.found}/${N_REAL}`);
    this._hud(p);
  }

  _report(p) {
    const term = this.cfg.terminal;
    if (Math.hypot(p.x - term[0], p.y - term[1]) > this.cfg.report_radius) { this.msg = "Walk to the control terminal (green pad) to file the report."; return; }
    if (!this.tags.length) { this.msg = "Nothing to report: plant at least one flag (F) on a suspected leak."; return; }
    // Best one-to-one assignment of flags to leaks (a greedy match could spend the flag of one leak on another).
    const R = this.cfg.tag_radius, S = this.sources; let best = [];
    const assign = (i, used, hits) => {
      if (i === S.length) { if (hits.length > best.length) best = hits; return; }
      this.tags.forEach((t, k) => { if (!used.includes(k) && Math.hypot(t.x - S[i].x, t.y - S[i].y) < R) assign(i + 1, [...used, k], [...hits, S[i]]); });
      assign(i + 1, used, hits);
    };
    assign(0, [], []);
    for (const s of S) s.found = best.includes(s);
    const found = best.length;
    this.found = found; this.finished = true; this.success = found === N_REAL;
    this.reveal = this.sources.map((s) => ({ x: s.x, y: s.y, found: s.found }));
    this.msg = this.success ? "Report accepted: all leaks located. Plant crews are on their way." : `Report filed: ${found} of ${N_REAL} leaks located.`;
  }

  _hud(p) {
    const el = document.getElementById("grab-status"); if (!el) return;
    const d = this.reading, bars = Math.max(0, Math.min(10, Math.round((Math.log10(Math.max(d, 0.4) / 0.4) / Math.log10(4000 / 0.4)) * 10)));
    const gauge = "█".repeat(bars) + "░".repeat(10 - bars), term = Math.hypot(p.x - this.cfg.terminal[0], p.y - this.cfg.terminal[1]);
    const lead = this.msg ? `<b>${this.msg}</b><br>` : "<b>Find the radioactive leaks, flag them (F), then report at the terminal (Enter).</b><br>";
    el.innerHTML = lead + `Dose rate <b>${d < 10 ? d.toFixed(1) : Math.round(d)} Gy/h</b> ${gauge} · Absorbed <b>${this.absorbed.toFixed(2)} / ${this.cfg.budget_gy} Gy</b><br>Flags ${this.tags.length}/${MAX_TAGS} · Terminal ${term.toFixed(0)} m${this.jets.load > 6 ? ` · <b style="color:#ffb35c">Steam jet pushing ${Math.round(this.jets.load)} N</b>` : ""}`;
  }

  // ---- benchmark interface ----
  isFinished() { return this.finished; }
  isSuccess() { return this.finished && this.success; }
  isFailed() { return this.dead; }
  failReason() { return "electronics fried by radiation"; }
  getMetrics() {
    return { "leaks found": `${this.found}/${N_REAL}`, flags: `${this.tags.length}/${MAX_TAGS}`, "dose (Gy)": `${this.absorbed.toFixed(1)}/${this.cfg.budget_gy}`, "peak rate (Gy/h)": Math.round(this.peak), falls: this.ctl.falls };
  }
  score(time, limit, success) {
    let s = 22 * this.found + (this.finished ? 9 : 0);
    if (success) s += 10 * Math.max(0, 1 - time / limit) + 15 * Math.max(0, 1 - this.absorbed / this.cfg.budget_gy);
    return Math.max(0, Math.min(100, s - 3 * this.ctl.falls));
  }
}
