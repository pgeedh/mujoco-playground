// Waist, arms and hands. The pretrained policy only drives the legs; this adds the motion people read as "walking":
// arms swinging in counter-phase with the legs, a little trunk rotation and lean into turns, breathing at rest.
// Actuators: waist yaw/roll/pitch 12-14, left arm 15-21, left hand 22-28, right arm 29-35, right hand 36-42 (position servos).
const L0 = [0.2, 0.2, 0, 1.28, 0, 0, 0], R0 = [0.2, -0.2, 0, 1.28, 0, 0, 0];
// fingers a third of the way closed: relaxed, not splayed. Actuator order differs per hand.
const LH = [0, 0.75, 0.45, -0.42, -0.5, -0.42, -0.5], RH = [0, -0.75, -0.45, 0.42, 0.5, 0.42, 0.5];

export class UpperBody {
  constructor() { this.reset(); }
  reset() { this.swing = 0; this.lean = [0, 0, 0]; this.t = 0; this.pose = 0; }
  /** speed: measured forward speed, turn: yaw rate reference, brace 0..1: arms out for balance (push, jump, fall). */
  apply(data, ctrl, dt, { speed = 0, turn = 0, accel = 0, brace = 0, gain = 1 }) {
    this.t += dt; const q = data.qpos, k = 1 - Math.exp(-dt / 0.05), amp = gain * Math.min(1, Math.abs(speed) / 0.5);
    const s = ((q[7 + 6] - q[7]) / 2) * amp;                                                                      // hip split: + when the left leg is ahead (hip pitch is negative forward)
    this.swing += k * (Math.max(-0.45, Math.min(0.45, s)) - this.swing); const w = this.swing, sl = 1 - Math.exp(-dt / 0.35), L = this.lean;
    L[0] += sl * (gain * 0.16 * turn - L[0]); L[1] += sl * (gain * -0.07 * turn * Math.min(1.2, Math.abs(speed)) - L[1]); L[2] += sl * (gain * (0.035 * speed + 0.03 * accel) - L[2]);
    this.pose += (1 - Math.exp(-dt / 0.12)) * (brace - this.pose); const p = this.pose, br = gain * Math.sin(this.t * 1.65) * (1 - Math.min(1, Math.abs(speed) * 2));   // about 16 breaths a minute
    ctrl[12] = L[0] - 0.22 * w; ctrl[13] = L[1]; ctrl[14] = L[2] + 0.008 * br;
    // left arm goes back (+) while the left leg is ahead
    for (let i = 0; i < 7; i++) { ctrl[15 + i] = L0[i]; ctrl[29 + i] = R0[i]; }
    ctrl[15] += 1.15 * w - 0.35 * p; ctrl[29] += -1.15 * w - 0.35 * p; ctrl[16] += 0.012 * br + 0.55 * p; ctrl[30] -= 0.012 * br + 0.55 * p;
    ctrl[18] -= 0.55 * Math.max(0, -w) + 0.12 * amp + 0.35 * p; ctrl[32] -= 0.55 * Math.max(0, w) + 0.12 * amp + 0.35 * p;
    for (let i = 0; i < 7; i++) { ctrl[22 + i] = LH[i]; ctrl[36 + i] = RH[i]; }
  }
}
