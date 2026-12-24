// Radiation field for the nuclear-plant mission (pure maths, no DOM).
// The leaking primary coolant carries N-16, a 6.13 MeV gamma emitter. For each point source
//   dose rate = A / (r^2 + eps) * B(mu x) * exp(-(mu x + mu_air r))
// where mu x sums linear attenuation coefficient times the length of the ray inside every absorber it crosses (concrete
// shields, the reactor's bio-shield and water, steam generators, pumps, turbine: plant_mission.json), and B is a
// Berger-form buildup factor for photons scattered back into the beam. Units are Gy/h; A is the dose rate at 1 m.
const BUILDUP_C = 0.5, BUILDUP_D = 0.02, EPS = 0.35;

/** Length fraction [0..1] of segment a->b inside a rectangle / circle (plan view). */
function inRect(ax, ay, bx, by, q) {
  let t0 = 0, t1 = 1; const dx = bx - ax, dy = by - ay;
  for (const [p, d] of [[-dx, ax - q.x0], [dx, q.x1 - ax], [-dy, ay - q.y0], [dy, q.y1 - ay]]) {
    if (p === 0) { if (d < 0) return null; } else { const r = d / p; if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r); }
  }
  return t1 > t0 ? [t0, t1] : null;
}
function inCircle(ax, ay, bx, by, cx, cy, r) {
  const dx = bx - ax, dy = by - ay, fx = ax - cx, fy = ay - cy, a = dx * dx + dy * dy || 1e-9, b = fx * dx + fy * dy, d = b * b - a * (fx * fx + fy * fy - r * r);
  if (d <= 0) return null;
  const s = Math.sqrt(d), t0 = Math.max(0, (-b - s) / a), t1 = Math.min(1, (-b + s) / a);
  return t1 > t0 ? [t0, t1] : null;
}

export class RadiationField {
  constructor({ absorbers, mu_air = 0.003, background = 0.4 }) { this.absorbers = absorbers; this.muAir = mu_air; this.bg = background; this.sources = []; }
  setSources(list) { this.sources = list; }
  /** Optical thickness (mean free paths) of solid material between two points. */
  thickness(s, x, y, z) {
    const L = Math.hypot(x - s.x, y - s.y, z - s.z); let mfp = 0;
    for (const q of this.absorbers) {
      const t = q.t === "rect" ? inRect(s.x, s.y, x, y, q) : inCircle(s.x, s.y, x, y, q.x, q.y, q.r); if (!t) continue;
      let [t0, t1] = t;                                                    // clip to the part of the ray below the absorber's top
      const dz = z - s.z, top = q.h;
      if (dz > 0) t1 = Math.min(t1, (top - s.z) / dz); else if (dz < 0) t0 = Math.max(t0, (top - s.z) / dz); else if (s.z > top) continue;
      if (t1 <= t0) continue;
      let len = (t1 - t0) * L;
      if (q.core) { const c = inCircle(s.x, s.y, x, y, q.x, q.y, q.core.r); if (c) { const k = Math.max(0, Math.min(t1, c[1]) - Math.max(t0, c[0])) * L; len -= k; mfp += k * q.core.mu; } }
      mfp += len * q.mu;
    }
    return mfp;
  }
  /** True dose rate in Gy/h at (x, y, z). */
  doseRate(x, y, z) {
    let d = this.bg;
    for (const s of this.sources) {
      const r2 = (x - s.x) ** 2 + (y - s.y) ** 2 + (z - s.z) ** 2, m = this.thickness(s, x, y, z);
      d += (s.A * (1 + BUILDUP_C * m * Math.exp(BUILDUP_D * m)) * Math.exp(-m - this.muAir * Math.sqrt(r2))) / (r2 + EPS);
    }
    return d;
  }
}

/** Pulse-counting dosimeter: the reading is a Poisson count over a short gate, so it flickers at low rates and steadies at high ones. */
export class Dosimeter {
  constructor(rng, { sensitivity = 40, gate = 0.2, tau = 0.6 } = {}) { this.rng = rng; this.k = sensitivity; this.gate = gate; this.a = 1 - Math.exp(-gate / tau); this.reading = 0.4; this.n = 0; this.t = 0; }
  _poisson(m) {
    if (m > 40) { const g = Math.sqrt(-2 * Math.log(1 - this.rng())) * Math.cos(2 * Math.PI * this.rng()); return Math.max(0, Math.round(m + Math.sqrt(m) * g)); }
    const L = Math.exp(-m); let k = 0, p = this.rng(); while (p > L) { k++; p *= this.rng(); } return k;
  }
  /** rate: true Gy/h. */
  step(rate, dt) {
    this.n += rate * this.k * dt; this.t += dt;
    if (this.t >= this.gate - 1e-9) { this.reading += this.a * (this._poisson(this.n) / (this.k * this.t) - this.reading); this.n = 0; this.t = 0; }
    return this.reading;
  }
}
