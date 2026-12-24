// Mars weather for the rover: thin-air wind with gusts, travelling dust devils, sunlight on the deck panel (pure JS).
import { makeRng } from "../../core/bench.js";
export const SUN = { elevation: (21 * Math.PI) / 180, azimuth: (152 * Math.PI) / 180 };   // late afternoon; azimuth from +x (east) counter-clockwise
export const SUN_DIR = [Math.cos(SUN.elevation) * Math.cos(SUN.azimuth), Math.cos(SUN.elevation) * Math.sin(SUN.azimuth), Math.sin(SUN.elevation)];
const RHO = 0.02, CDA = 0.62;                                  // kg/m3; drag area of the Husky (m2)
const SOLAR = 590, TAU = 0.55, PANEL = 0.42, ETA = 0.29;     // W/m2 at Mars, dust optical depth, deck panel area (m2), cell efficiency

export class Weather {
  constructor(seed, half) {
    this.half = half; this.rng = makeRng(seed * 6151 + 29); const r = this.rng;
    this.dir = -2.5 + r() * 0.9; this.mean = 6 + r() * 4; this.gust = 0; this.t = 0; this.wind = [0, 0]; this.panelDust = 0.12;
    this.devils = [0, 1].map((k) => this._spawn(k === 0 ? 0.55 : 0.1));
  }
  _spawn(along) {
    const r = this.rng, H = this.half, c = Math.cos(this.dir), s = Math.sin(this.dir), off = (r() - 0.5) * 1.3 * H, d = H * (-1.25 + 2.5 * along);
    return { x: c * d - s * off, y: s * d + c * off, r: 0.9 + r() * 1.3, vmax: 13 + r() * 9, h: 9 + r() * 14, phase: r() * 6.28, spin: r() < 0.5 ? 1 : -1, age: 0, strength: 0 };
  }
  step(dt) {
    this.t += dt; const r = this.rng;
    this.gust += (-this.gust / 3) * dt + 2.6 * Math.sqrt(dt) * (r() + r() + r() - 1.5) * 1.6;
    const u = Math.max(0, this.mean + this.gust), a = this.dir + 0.25 * Math.sin(this.t * 0.11) + 0.1 * Math.sin(this.t * 0.7);
    this.wind = [u * Math.cos(a), u * Math.sin(a)]; this.speed = u;
    this.devils.forEach((d, i) => {
      d.age += dt; d.strength = Math.min(1, d.age / 4);
      const w = this.dir + 0.9 * Math.sin(d.phase + this.t * 0.17); d.x += Math.cos(w) * 0.28 * this.mean * dt; d.y += Math.sin(w) * 0.28 * this.mean * dt;
      if (Math.hypot(d.x, d.y) > this.half * 1.7) this.devils[i] = this._spawn(0);
    });
  }
  /** Air velocity at (x, y): wind plus the Rankine vortices of the dust devils. */
  air(x, y) {
    let ux = this.wind[0], uy = this.wind[1];
    for (const d of this.devils) {
      const dx = x - d.x, dy = y - d.y, q = Math.hypot(dx, dy) + 1e-6; if (q > 14) continue;
      const vt = d.spin * d.strength * d.vmax * (q < d.r ? q / d.r : d.r / q), vr = -0.3 * Math.abs(vt); ux += (-dy / q) * vt + (dx / q) * vr; uy += (dx / q) * vt + (dy / q) * vr;
    }
    return [ux, uy];
  }
  drag(x, y, vx, vy) { const a = this.air(x, y), ux = a[0] - vx, uy = a[1] - vy, k = 0.5 * RHO * CDA * Math.hypot(ux, uy); return [k * ux, k * uy]; }
  /** Electrical power (W) from the deck panel whose normal is n (world). */
  solar(n) {
    const direct = Math.max(0, n[0] * SUN_DIR[0] + n[1] * SUN_DIR[1] + n[2] * SUN_DIR[2]) * Math.exp(-TAU / Math.sin(SUN.elevation));
    return SOLAR * PANEL * ETA * (1 - this.panelDust) * (direct + 0.55 * Math.sin(SUN.elevation) * (1 - Math.exp(-TAU / Math.sin(SUN.elevation))));
  }
  /** Air temperature (deg C), falling through the late afternoon. */
  get temperature() { return -46 - this.t * 0.02; }
}
