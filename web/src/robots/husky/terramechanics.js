// Wheel-soil interaction for the rover (pure JS, no DOM: also runs in node, see scripts/husky/test_mission.mjs).
//
// MuJoCo's rigid contact is switched off between the wheels and the terrain (the wheels still collide with rocks). Instead each wheel gets
//   normal force   Bekker pressure-sinkage  p = (kc/b + kphi) z^n  integrated under a rigid wheel, plus soil damping. Compaction is plastic:
//                  the rut stays, the soil unloads stiffly, and a second pass over the same rut sinks (and resists) much less.
//   traction       Mohr-Coulomb limit  c A + W tan(phi), mobilised by Janosi-Hanamoto shear  1 - exp(-j / K). The shear displacement j is a state
//                  that builds up with slip and is carried away as the wheel rolls, so steady driving gives j = slip * contact length
//                  while a parked wheel holds a slope like static friction.
//   slip-sinkage   a spinning wheel digs: sinkage grows with slip.
//   resistance     compaction work ahead of the wheel and passive earth pressure on the buried side wall when skidding.
//
// Strength (c, phi): Moore et al. 1987, Viking Lander soils: "drift" 1.6 +- 1.2 kPa, 18 +- 2.4 deg (we take the weak end) and "crusty to cloddy"
// 1.1 +- 0.8 kPa, 34.5 +- 4.7 deg. Stiffness and K are representative of dry sandy Mars simulants, not measured in situ.
export const SOILS = {
  dune:    { name: "loose dune sand", kc: 900,  kphi: 1.8e5, n: 1.0, c: 500,  phi: 20.4, K: 0.018, ks: 1.2, gamma: 1300 },
  crust:   { name: "crusted plain",   kc: 1400, kphi: 1.5e6, n: 1.0, c: 1100, phi: 34.5, K: 0.012, ks: 0.6, gamma: 1500 },
  bedrock: { name: "bedrock",         kc: 0,    kphi: 3.8e7, n: 1.0, c: 0,    phi: 37.0, K: 0.004, ks: 0.0, gamma: 2600 },
};
export const WHEEL = { R: 0.1651, b: 0.1143, x: 0.256, y: 0.2775, z: 0.03282 };       // wheel radius, width, position in the base frame
const MOUNT = [[1, 1], [1, -1], [-1, 1], [-1, -1]];                                       // fl fr rl rr
const RIM = [...Array(17)].map((_, i) => ((i - 8) * 7.5 * Math.PI) / 180);
const DAMP = 420;                                                                          // N s/m per wheel

export class Terramechanics {
  /** ground(x,y): terrain height. soilAt(x,y): [dune, bedrock] weights 0..1. */
  constructor({ ground, soilAt, half, g = 3.71 }) {
    Object.assign(this, { ground, soilAt, half, g });
    this.cell = 0.05; this.n = Math.ceil((2 * half) / this.cell); this.rut = new Float32Array(this.n * this.n);
    this.wheels = MOUNT.map(() => ({ jx: 0, jy: 0, slip: 0, slipLP: 0, z: 0, N: 0, Fx: 0, Fy: 0, Rc: 0, contact: false, p: [0, 0, 0], soil: [0, 0], force: [0, 0, 0], torque: [0, 0, 0] }));
  }
  reset() { this.rut.fill(0); for (const w of this.wheels) { w.jx = w.jy = w.slip = w.slipLP = w.z = w.N = w.Fx = w.Fy = w.Rc = 0; w.contact = false; w.force.fill(0); w.torque.fill(0); } }

  rutAt(x, y) {
    const fx = (x + this.half) / this.cell - 0.5, fy = (y + this.half) / this.cell - 0.5, j = Math.floor(fx), i = Math.floor(fy), n = this.n, r = this.rut;
    if (i < 0 || j < 0 || i >= n - 1 || j >= n - 1) return 0;
    const tx = fx - j, ty = fy - i, k = i * n + j;
    return (r[k] * (1 - tx) + r[k + 1] * tx) * (1 - ty) + (r[k + n] * (1 - tx) + r[k + n + 1] * tx) * ty;
  }
  _press(x, y, tx, ty, z, len) {                  // stamp the wheel's footprint into the rut map
    const c = this.cell, n = this.n;
    for (let u = -len / 2; u <= len / 2 + 1e-6; u += Math.max(0.03, len / 2)) for (let v = -WHEEL.b / 2; v <= WHEEL.b / 2 + 1e-6; v += WHEEL.b / 3) {
      const j = Math.floor((x + tx * u - ty * v + this.half) / c), i = Math.floor((y + ty * u + tx * v + this.half) / c);
      if (i >= 0 && j >= 0 && i < n && j < n && this.rut[i * n + j] < z) this.rut[i * n + j] = z;
    }
  }
  _soil(dune, rock) {
    const D = SOILS.dune, C = SOILS.crust, B = SOILS.bedrock, wd = dune * (1 - rock), wc = (1 - dune) * (1 - rock), mix = (k) => wd * D[k] + wc * C[k] + rock * B[k];
    const k = Math.exp(wd * Math.log(D.kc / WHEEL.b + D.kphi) + wc * Math.log(C.kc / WHEEL.b + C.kphi) + rock * Math.log(B.kphi));
    return { k, n: mix("n"), c: mix("c"), tan: Math.tan((mix("phi") * Math.PI) / 180), phi: (mix("phi") * Math.PI) / 180, K: mix("K"), ks: mix("ks"), gamma: mix("gamma") };
  }

  /** p: base position, m: 3x3 rotation (row-major), v / w: world linear / angular velocity, om: wheel speeds (rad/s). Fills wheels[i].force / torque
   *  (world frame, torque about the wheel centre). */
  step(dt, p, m, v, w, om) {
    const { R, b } = WHEEL, D = 2 * R, ax = m[1], ay = m[4], az = m[7];                    // axle direction = body y
    for (let i = 0; i < 4; i++) {
      const W = this.wheels[i], lx = MOUNT[i][0] * WHEEL.x, ly = MOUNT[i][1] * WHEEL.y, lz = WHEEL.z;
      const rx = m[0] * lx + m[1] * ly + m[2] * lz, ry = m[3] * lx + m[4] * ly + m[5] * lz, rz = m[6] * lx + m[7] * ly + m[8] * lz;
      const cx = p[0] + rx, cy = p[1] + ry, cz = p[2] + rz; W.p[0] = cx; W.p[1] = cy; W.p[2] = cz;
      // deepest point of the rim below the original ground, and the penetration-weighted contact angle
      let pen = 0, sum = 0, ang = 0;
      for (const a of RIM) {
        const s = Math.sin(a) * R, c = Math.cos(a) * R, qx = cx + m[0] * s - m[2] * c, qy = cy + m[3] * s - m[5] * c, qz = cz + m[6] * s - m[8] * c;
        const d = this.ground(qx, qy) - qz; if (d > 0) { sum += d * d; ang += d * d * a; if (d > pen) pen = d; }
      }
      W.force.fill(0); W.torque.fill(0);
      if (pen <= 0 || m[8] < 0.2) { W.contact = false; W.N = W.Fx = W.Fy = W.Rc = W.z = 0; W.jx = W.jy = 0; W.slip = 0; continue; }
      W.contact = true; ang /= sum;
      const s = Math.sin(ang), c = Math.cos(ang), ux = m[0] * s - m[2] * c, uy = m[3] * s - m[5] * c, uz = m[6] * s - m[8] * c;    // centre -> contact
      const gx = cx + ux * R, gy = cy + uy * R, e = 0.08;
      let nx = -(this.ground(gx + e, gy) - this.ground(gx - e, gy)) / (2 * e), ny = -(this.ground(gx, gy + e) - this.ground(gx, gy - e)) / (2 * e), nz = 1;
      const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
      let z = pen * nz;
      const [dune, rock] = this.soilAt(gx, gy), S = this._soil(dune, rock); W.soil[0] = dune; W.soil[1] = rock;
      // tangent frame: t forward, l left
      let tx = ay * nz - az * ny, ty = az * nx - ax * nz, tz = ax * ny - ay * nx; const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      const qx = ny * tz - nz * ty, qy = nz * tx - nx * tz, qz = nx * ty - ny * tx;
      const vx = v[0] + w[1] * rz - w[2] * ry, vy = v[1] + w[2] * rx - w[0] * rz, vz = v[2] + w[0] * ry - w[1] * rx;       // wheel centre velocity
      const vt = vx * tx + vy * ty + vz * tz, vl = vx * qx + vy * qy + vz * qz, vn = vx * nx + vy * ny + vz * nz, rim = om[i] * (R - z / 2);
      const vmax = Math.max(Math.abs(rim), Math.abs(vt)); W.slip = vmax > 0.05 ? Math.max(-1, Math.min(1, (rim - vt) / vmax)) : 0;
      const skid = vmax > 0.05 ? Math.min(1, Math.hypot(rim - vt, vl) / Math.max(vmax, Math.abs(vl))) : 0; W.slipLP += (skid - W.slipLP) * Math.min(1, dt / 0.35);

      // --- normal force: virgin Bekker curve, or stiff unloading inside an existing rut
      const soft = 1 + S.ks * W.slipLP, ke = S.k / Math.pow(soft, S.n + 0.5), virgin = (d) => ((b * ke * (3 - S.n)) / 3) * Math.sqrt(D) * Math.pow(d, S.n + 0.5);
      const rut = this.rutAt(gx, gy), el = Math.max(0.0015, 0.15 * rut);
      let N = z >= rut ? virgin(z) : virgin(rut) * Math.max(0, 1 - (rut - z) / el);
      if (z > 0.12) N += 3e4 * (z - 0.12);                                                    // chassis-deep: denser soil below
      if (N > 0) N = Math.max(0, N - DAMP * vn);
      W.N = N; W.z = z; const len = Math.sqrt(D * Math.max(z, 1e-4)), A = b * len;

      // --- traction: Janosi-Hanamoto with a transported shear displacement
      const Fmax = S.c * A * (N > 1 ? 1 : 0) + N * S.tan, relax = 1 + (Math.abs(rim) * dt) / len;
      W.jx = (W.jx + (vt - rim) * dt) / relax; W.jy = (W.jy + vl * dt) / relax;
      let j = Math.hypot(W.jx, W.jy); const jm = 6 * S.K; if (j > jm) { W.jx *= jm / j; W.jy *= jm / j; j = jm; }
      const q = j > 1e-9 ? (-Fmax * (1 - Math.exp(-j / S.K))) / j : 0;
      let Ft = q * W.jx - 60 * (vt - rim), Fl = q * W.jy - 60 * vl; const F = Math.hypot(Ft, Fl); if (F > Fmax) { Ft *= Fmax / F; Fl *= Fmax / F; }
      // --- resistances (act on the wheel body, not as drive torque)
      const dir = Math.tanh(vt / 0.03), ahead = Math.min(z, this.rutAt(gx + tx * Math.sign(vt) * (len + 0.07), gy + ty * Math.sign(vt) * (len + 0.07)));
      W.Rc = Math.min(0.6 * N, (b * ke * (Math.pow(z, S.n + 1) - Math.pow(ahead, S.n + 1))) / (S.n + 1));
      const Kp = Math.tan(Math.PI / 4 + S.phi / 2) ** 2, side = len * z * (0.5 * S.gamma * this.g * z * Kp + 2 * S.c * Math.sqrt(Kp)) * Math.tanh(vl / 0.03);
      W.Fx = Ft; W.Fy = Fl;

      // normal force is radial in the wheel plane (a free-rolling wheel gets no torque from it), plus the side component of a cross slope
      const na = nx * ax + ny * ay + nz * az, ir = Math.sqrt(Math.max(0, 1 - na * na)), Nx = -ux * ir + ax * na, Ny = -uy * ir + ay * na, Nz = -uz * ir + az * na;
      const Tx = Ft * tx + Fl * qx, Ty = Ft * ty + Fl * qy, Tz = Ft * tz + Fl * qz, ro = R - z / 2, hx = ux * ro, hy = uy * ro, hz = uz * ro;
      const rs = -W.Rc * dir;
      W.force[0] = N * Nx + Tx + rs * tx - side * qx; W.force[1] = N * Ny + Ty + rs * ty - side * qy; W.force[2] = N * Nz + Tz + rs * tz - side * qz;
      W.torque[0] = hy * Tz - hz * Ty; W.torque[1] = hz * Tx - hx * Tz; W.torque[2] = hx * Ty - hy * Tx;
      const h = Math.hypot(tx, ty) || 1; if (N > 1) this._press(gx, gy, tx / h, ty / h, z, Math.min(len, 0.1));
    }
    return this.wheels;
  }
}
