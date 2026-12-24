// Quiet standing, jumping and assisted stand-up: model-based control that takes the legs over from the walking policy.
const G = 9.81, STAND = [-0.1, 0, 0, 0.3, -0.2, 0], KP = [150, 150, 100, 200, 0, 0], KD = [4, 4, 3, 5, 1.2, 1.2], LIM = [88, 139, 88, 139, 50, 50];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

/** Everything the balance laws need, in the robot's heading frame. In reality: leg kinematics + IMU. */
export function bodyState(data, ids, mass, out = {}) {
  const q = data.qpos, qw = q[3], qx = q[4], qy = q[5], qz = q[6], yaw = Math.atan2(2 * (qw * qz + qx * qy), 1 - 2 * (qy * qy + qz * qz)), c = Math.cos(yaw), s = Math.sin(yaw), v = data.qvel, X = data.xpos, C = data.subtree_com;
  const L = ids.lfoot * 3, R = ids.rfoot * 3, P = ids.pelvis * 3, mx = (X[L] + X[R]) / 2, my = (X[L + 1] + X[R + 1]) / 2, dx = C[P] - mx, dy = C[P + 1] - my;
  Object.assign(out, { yaw, x: dx * c + dy * s, y: -dx * s + dy * c, vx: v[0] * c + v[1] * s, vy: -v[0] * s + v[1] * c, w: v[5], pitch: Math.asin(clamp(2 * (qw * qy - qz * qx), -1, 1)), roll: Math.atan2(2 * (qw * qx + qy * qz), 1 - 2 * (qx * qx + qy * qy)), wp: v[4], wr: v[3],
    h: C[P + 2] - Math.min(X[L + 2], X[R + 2]) + 0.035, zl: X[L + 2], zr: X[R + 2], up: 1 - 2 * (qx * qx + qy * qy), mass,
    lx: (X[L] - mx) * c + (X[L + 1] - my) * s, ly: -(X[L] - mx) * s + (X[L + 1] - my) * c });
  return out;
}

export class Stander {
  constructor() { this.active = false; }
  /** Can the robot stop stepping now? Both feet down, slow, and the capture point well inside the feet. */
  ready(b) { const w = Math.sqrt(G / b.h); return Math.abs(b.zl - b.zr) < 0.012 && Math.min(b.zl, b.zr) < 0.06 && Math.abs(b.x + b.vx / w - 0.035) < 0.055 && Math.abs(b.y + b.vy / w) < 0.05 && Math.abs(b.lx) < 0.09 && Math.abs(b.ly) > 0.075 && Math.hypot(b.wp, b.wr) < 1.0 && b.up > 0.98; }
  lost(b) { const w = Math.sqrt(G / b.h), cx = b.x + b.vx / w, cy = b.y + b.vy / w; return cx > 0.125 || cx < -0.075 || Math.abs(cy) > Math.abs(b.ly) + 0.03 || b.up < 0.94; }
  enter(data, ctrl) {
    this.active = true; this.t = 0; this.q0 = Array.from({ length: 12 }, (_, i) => data.qpos[7 + i]); this.tau0 = Array.from({ length: 12 }, (_, i) => ctrl[i]);
    this.target = this.q0.slice();
  }
  exit() { this.active = false; }
  /** Leg torques. crouch bends the knees (rad), shift moves the weight sideways (m). */
  torques(data, b, dt, out, { crouch = 0, shift = 0, lean = 0, air = false, push = 0, back = 0 } = {}) {
    this.t += dt; const w = Math.sqrt(G / b.h), W = b.mass * G, settle = smooth(this.t / 2.5), hold = 1 - smooth(this.t / 0.05);
    // where the centre of pressure must be to bring the centre of mass back over the middle of the feet
    const xi = b.x + b.vx / w, xr = 0.035 + lean, px = clamp(xi + 0.9 * (xi - xr), -0.035, 0.105), eta = b.y + b.vy / w, py = clamp(0.9 * (eta - shift) + eta, -0.09, 0.09);
    const share = clamp(0.5 + py / (2 * Math.max(0.08, Math.abs(b.ly))), 0.1, 0.9);                              // load carried by the left foot
    for (let s = 0; s < 2; s++) {
      const o = s * 6, F = W * (s ? 1 - share : share), fx = s ? -b.lx : b.lx;
      const sym = [STAND[0] - crouch, 0, 0, STAND[3] + 2 * crouch, 0, 0];
      for (let j = 0; j < 6; j++) {
        // keep the stance the feet landed in; only the knee height drifts to nominal
        const keep = this.q0[o + j], nom = j === 3 || j === 0 ? sym[j] + (keep - (this.q0[j] + this.q0[6 + j]) / 2) : keep, tg = keep + (nom - keep) * Math.max(settle, crouch ? 1 : 0), i = o + j, q = data.qpos[7 + i], dq = data.qvel[6 + i];
        let tau = KP[j] * (tg - q) - KD[j] * dq;
        if (j === 0) tau += (90 + 160 * push) * (b.pitch + push * back) + (6 + 10 * push) * b.wp;                                                              // hips keep the trunk upright
        if (j === 1) tau += 90 * b.roll + 6 * b.wr;
        if (air) {                                                                                                // flight: swing the feet to where the capture point will be, soles level
          const hip = STAND[0] - crouch - clamp(b.vx / w * 0.8, -0.1, 0.12), kn = STAND[3] + 2 * crouch, a = [hip, 0, 0, kn, clamp(-hip - kn - b.pitch, -0.6, 0.4), 0][j], kp = [110, 90, 60, 110, 45, 45][j];
          out[i] = clamp(kp * (a - q) - [3, 3, 2, 3, 1.5, 1.5][j] * dq, -LIM[j], LIM[j]); continue; }
        if (j === 3) tau -= F * 0.045;                                                                             // knee gravity load
        if (j === 4) tau += F * clamp(px - fx, -0.035, 0.105); if (j === 5) tau += -F * clamp(0.5 * (py - 0), -0.018, 0.018);
        out[i] = clamp(tau + hold * (this.tau0[i] - tau), -LIM[j], LIM[j]);
      }
    }
    return out;
  }
}
