// Player input -> smooth velocity reference -> command for the pretrained policy.
// The policy only takes (vx, vy, yaw rate) and under-delivers: measured on flat ground it walks at about 0.78 of the
// forward command, 0.80 sideways and 0.90 in yaw. The shaper therefore ramps the reference, applies the inverse of those
// measured gains, closes a slow loop on the measured velocity and holds the heading when no turn is asked for.
export const SPEED = { walk: 0.8, fast: 1.25, precise: 0.35, back: 0.6, side: 0.45, sideFast: 0.6, turn: 0.9, turnPrecise: 0.5 };
const ACC = 1.3, DEC = 1.9, ACC_Y = 1.0, ACC_W = 3.5, GAIN = { fwd: 0.78, back: 1.0, left: 0.78, right: 0.86, yaw: 0.9 }, CMD_MAX = [2.0, 0.8, 1.5];
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (x, m) => Math.max(-m, Math.min(m, x)), dead = (x) => (Math.abs(x) < 0.14 ? 0 : (x - Math.sign(x) * 0.14) / 0.86);

/** Keyboard + standard gamepad -> { x, y, w } in [-1, 1] and a speed mode. */
export function readInput(keys) {
  const k = (c) => (keys[c] ? 1 : 0), o = { x: k("KeyW") - k("KeyS"), y: k("KeyQ") - k("KeyE"), w: k("KeyA") - k("KeyD"), fast: !!(keys.ShiftLeft || keys.ShiftRight), precise: !!keys.KeyZ, jump: !!keys.Space, flag: false, pad: false };
  const pads = typeof navigator !== "undefined" && navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) { if (!p || p.mapping !== "standard") continue; const [a, b, c] = [dead(p.axes[0]), dead(p.axes[1]), dead(p.axes[2])], q = (i) => p.buttons[i] && p.buttons[i].pressed; if (a || b || c || q(0)) o.pad = true;
    if (a || b) { o.x = -b; o.y = -a; } if (c) o.w = -c; o.fast ||= q(7) || q(10); o.precise ||= q(6); o.jump ||= q(0); break; }
  return o;
}

export class CommandShaper {
  constructor() { this.reset(); }
  reset() { this.ref = [0, 0, 0]; this.vel = [0, 0, 0]; this.int = [0, 0, 0]; this.heading = null; this.cmd = [0, 0, 0]; this.idle = 0; this.push = 0; this.upset = 0; this.fast = [0, 0]; }
  /** Called at 50 Hz. meas: body-frame { vx, vy, w } and yaw. Returns the policy command. */
  step(input, meas, dt, f) {
    const s = SPEED, vF = input.precise ? s.precise : input.fast ? s.fast : s.walk, vS = input.precise ? s.precise * 0.7 : input.fast ? s.sideFast : s.side;
    const want = [input.x > 0 ? input.x * vF : input.x * Math.min(vF, s.back), input.y * vS, input.w * (input.precise ? s.turnPrecise : s.turn)];
    want[0] *= (1 - 0.18 * Math.min(1, Math.abs(input.w)) * (input.fast ? 1.4 : 0.6));               // ease off through turns
    const calm = f.push ? 1 - Math.min(0.7, Math.max(0, this.upset - 0.25) * 1.6) : 1; want[2] *= calm; if (want[0] > 0) want[0] *= calm;    // knocked off balance: recover first, then turn
    const r = this.ref, ramp = (i, a, d) => { const e = want[i] - r[i], m = (Math.abs(want[i]) > Math.abs(r[i]) && want[i] * r[i] >= 0 ? a : d) * dt; r[i] += clamp(e, m); };
    ramp(0, ACC, DEC); ramp(1, ACC_Y, DEC); ramp(2, ACC_W, ACC_W);
    this.idle = want.every((v) => v === 0) && r.every((v) => Math.abs(v) < 1e-3) ? this.idle + dt : 0;
    // velocity averaged over about one gait cycle (0.8 s)
    const k = 1 - Math.exp(-dt / 0.4), kf = 1 - Math.exp(-dt / 0.08), v = this.vel, m = [meas.vx, meas.vy, meas.w]; for (let i = 0; i < 3; i++) v[i] += k * (m[i] - v[i]);
    for (let i = 0; i < 2; i++) this.fast[i] += kf * (m[i] - this.fast[i]);
    // heading hold
    let w = r[2]; if (Math.abs(r[2]) > 0.02 || this.heading === null) this.heading = meas.yaw + r[2] * 0.12; else w += clamp(1.6 * wrap(this.heading - meas.yaw), 0.5);
    if (Math.abs(wrap(this.heading - meas.yaw)) > 0.9) this.heading = meas.yaw;
    const moving = Math.hypot(r[0], r[1]) > 0.05, c = [r[0] / (r[0] > 0 ? GAIN.fwd : GAIN.back), r[1] / (r[1] > 0 ? GAIN.left : GAIN.right), w / GAIN.yaw];
    for (let i = 0; i < 2; i++) { const e = r[i] - v[i]; this.int[i] = moving ? clamp(this.int[i] + e * dt * 0.5, 0.25) : this.int[i] * 0.93; c[i] += 0.25 * e + this.int[i]; }
    // Push recovery: a sudden velocity error means the capture point left the feet. Yield: command a step in the direction
    // of the push, proportional to the excess, instead of fighting it; it fades as the error does.
    const ex = this.fast[0] - r[0], ey = this.fast[1] - r[1], E = Math.hypot(Math.max(0, Math.abs(ex) - 0.15), ey), g = f.push ? Math.max(0, E - 0.4) / (E || 1) : 0; this.push = g * E; this.upset += (E > this.upset ? 0.5 : 0.06) * (E - this.upset);
    if (g > 0) { c[0] += f.pushGain * g * ex; c[1] += f.pushGain * g * ey; this.int[0] *= 0.9; this.int[1] *= 0.9; }
    for (let i = 0; i < 3; i++) this.cmd[i] = clamp(c[i], CMD_MAX[i]);
    return this.cmd;
  }
}
