// Steam jets as a physical load. A leak is modelled as a free turbulent round jet: its momentum flux J (N) is conserved
// along the axis while the jet widens linearly (Gaussian profile, half-width b = 0.11 s + nozzle), so the drag on a body
// of frontal area A at axial distance s and radial offset r is  J * Cd * A/(pi b^2) * exp(-(r/b)^2), at most J.
const SPREAD = 0.11, NOZZLE = 0.02, CD = 1.1;

export class SteamJets {
  /** bodies: [{ id, area }] MuJoCo bodies that feel the jets. */
  constructor(candidates, thrust, bodies) { this.jets = candidates; this.J = thrust; this.bodies = bodies; this.load = 0; }
  /** Force (N) of all jets on a body of frontal area A at p. */
  force(px, py, pz, A, out) {
    out[0] = out[1] = out[2] = 0;
    for (const j of this.jets) {
      const x = px - j.x, y = py - j.y, z = pz - j.z, d = j.dir, s = x * d[0] + y * d[1] + z * d[2];
      if (s < 0.05 || s > 6) continue;
      const b = NOZZLE + SPREAD * s, R = Math.sqrt(A / Math.PI), r = Math.max(0, Math.sqrt(Math.max(0, x * x + y * y + z * z - s * s)) - R * 0.8);
      const f = this.J * Math.min(1, (CD * A) / (Math.PI * (b * b + R * R * 0.25))) * Math.exp(-((r / b) ** 2));
      out[0] += f * d[0]; out[1] += f * d[1]; out[2] += f * d[2];
    }
    return out;
  }
  /** Writes (never accumulates) the jet load of each body into xfrc_applied. Call before every mj_step. */
  apply(data, scale = 1) {
    const F = data.xfrc_applied, P = data.xipos, f = this._f || (this._f = [0, 0, 0]); this.load = 0;
    this.bodies.forEach(({ id, area }, i) => {
      this.force(P[id * 3], P[id * 3 + 1], P[id * 3 + 2], area, f);
      for (let k = 0; k < 3; k++) { F[id * 6 + k] = f[k] * scale; F[id * 6 + 3 + k] = 0; }
      if (this.robotCount === undefined || i < this.robotCount) this.load += Math.hypot(...f) * scale;
    });
  }
  clear(data) { for (const { id } of this.bodies) for (let k = 0; k < 6; k++) data.xfrc_applied[id * 6 + k] = 0; }
}
