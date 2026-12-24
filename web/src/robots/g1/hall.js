// Set dressing of the reactor hall: every pipe, vessel, truss, valve and sign, built procedurally from plant_mission.json
// and merged per material (a few dozen draw calls). Visual only; the matching colliders are in plant.xml.
// Inputs are MuJoCo coordinates (z up); V() converts to three.js (y up).
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const V = (x, y, z) => new THREE.Vector3(x, z, -y);
const UP = new THREE.Vector3(0, 1, 0), ROOF = 12;

export class HallBuilder {
  constructor(mats, signs) { this.m = mats; this.signs = signs; this.b = new Map(); this.bolts = []; }
  add(mat, g, matrix) {
    if (matrix) g.applyMatrix4(matrix);
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
    if (!this.b.has(mat)) this.b.set(mat, []); this.b.get(mat).push(g); return g;
  }
  /** World-space box projection, in metres. */
  _boxUV(g) {
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); if (ay > ax && ay > az) uv.setXY(i, p.getX(i), p.getZ(i)); else if (ax > az) uv.setXY(i, p.getZ(i), p.getY(i)); else uv.setXY(i, p.getX(i), p.getY(i)); }
    return g;
  }
  _scaleUV(g, u, v) { const a = g.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * u, a.getY(i) * v); return g; }
  /** Axis-aligned (or rotated about z) box by its extents. */
  box(mat, x0, x1, y0, y1, z0, z1, rot = null) {
    const g = new THREE.BoxGeometry(x1 - x0, z1 - z0, y1 - y0), M = new THREE.Matrix4(), c = V((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    if (rot) M.makeRotationFromEuler(rot); M.setPosition(c); g.applyMatrix4(M); return this.add(mat, this._boxUV(g));
  }
  beam(mat, a, b, w, h = w) { const A = V(...a), B = V(...b), L = A.distanceTo(B), g = this._scaleUV(new THREE.BoxGeometry(w, L, h), 1, L); return this.add(mat, g, new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, B.clone().sub(A).normalize()), new THREE.Vector3(1, 1, 1))); }
  cyl(mat, a, b, r, r2 = r, seg = 20, open = false) { const A = V(...a), B = V(...b), L = A.distanceTo(B), g = this._scaleUV(new THREE.CylinderGeometry(r2, r, L, seg, 1, open), 6.28 * r, L); return this.add(mat, g, new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, B.clone().sub(A).normalize()), new THREE.Vector3(1, 1, 1))); }
  /** Solid of revolution about a vertical axis at (x, y), or about `axis`. profile: [[r, z], ...] bottom to top. */
  lathe(mat, x, y, profile, seg = 64, z = 0, axis = null) {
    const g = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(Math.max(r, 1e-4), h)), seg), R = Math.max(...profile.map((p) => p[0]));
    const arc = [0], n = profile.length, uv = g.attributes.uv; for (let j = 1; j < n; j++) arc.push(arc[j - 1] + Math.hypot(profile[j][0] - profile[j - 1][0], profile[j][1] - profile[j - 1][1]));
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6.28 * R, arc[i % n]);            // texture follows the true arc length
    const M = new THREE.Matrix4(); if (axis) M.makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, V(...axis).normalize())); M.setPosition(V(x, y, z)); return this.add(mat, g, M);
  }
  /** Round foundation pad: bevelled side plus a flat, planar-textured top. */
  pad(mat, x, y, r, h, seg = 72) { this.lathe(mat, x, y, [[r, 0], [r, h - 0.05], [r - 0.05, h]], seg); const g = new THREE.CircleGeometry(r - 0.05, seg).rotateX(-Math.PI / 2).applyMatrix4(new THREE.Matrix4().setPosition(V(x, y, h))); this.add(mat, this._boxUV(g)); }
  /** Smooth curve through a coarse lathe profile (cast, rounded parts). */
  curve(profile, n = 28) { return new THREE.SplineCurve(profile.map((p) => new THREE.Vector2(...p))).getPoints(n).map((p) => [Math.max(0, p.x), p.y]); }
  ring(mat, c, axis, R, r, seg = 48) { return this.add(mat, this._scaleUV(new THREE.TorusGeometry(R, r, 10, seg), 6.28 * R, 6.28 * r), new THREE.Matrix4().compose(V(...c), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), V(...axis).normalize()), new THREE.Vector3(1, 1, 1))); }
  boltCircle(c, axis, R, n, s = 0.022) {
    const A = V(...axis).normalize(), q = new THREE.Quaternion().setFromUnitVectors(UP, A), C = V(...c);
    for (let k = 0; k < n; k++) { const a = (k / n) * 6.2832; this.bolts.push(new THREE.Matrix4().compose(new THREE.Vector3(Math.cos(a) * R, 0, Math.sin(a) * R).applyQuaternion(q).add(C), q, new THREE.Vector3(s, s, s))); }
  }
  /** A bolted flange pair across a pipe of radius r. */
  flange(c, axis, r, mat = "stainless") {
    const a = new THREE.Vector3(...axis).normalize().toArray(), t = 0.03 + r * 0.1, p = (d) => c.map((v, i) => v + a[i] * d), R = r * 1.45 + 0.03;
    this.cyl(mat, p(-t), p(-0.006), R, R, 36); this.cyl(mat, p(0.006), p(t), R, R, 36); this.cyl("rubber", p(-0.006), p(0.006), r * 1.2, r * 1.2, 24);
    const n = Math.max(8, Math.round((6.28 * R) / 0.16)); this.boltCircle(p(t + 0.008), a, (R + r) / 2 + 0.01, n, 0.016 + r * 0.05); this.boltCircle(p(-t - 0.008), a, (R + r) / 2 + 0.01, n, 0.016 + r * 0.05);
  }
  /** Pipe run through points with real elbows, jacket bands every `band` m, optional colour bands. */
  pipe(mat, pts, r, { bend = r * 2.6, band = 1.2, bandMat = "stainless", flangeEnds = false, seg = 24, hangers = 0 } = {}) {
    const P = pts.map((p) => V(...p)), path = new THREE.CurvePath(); let from = P[0];
    for (let i = 1; i < P.length; i++) {
      if (i === P.length - 1) { path.add(new THREE.LineCurve3(from, P[i])); break; }
      const d0 = P[i].clone().sub(P[i - 1]), d1 = P[i + 1].clone().sub(P[i]), k = Math.min(bend, d0.length() * 0.48, d1.length() * 0.48), a = P[i].clone().addScaledVector(d0.normalize(), -k), b = P[i].clone().addScaledVector(d1.normalize(), k);
      path.add(new THREE.LineCurve3(from, a)); const c = 0.5523 * k; path.add(new THREE.CubicBezierCurve3(a, a.clone().addScaledVector(d0, c), b.clone().addScaledVector(d1, -c), b)); from = b;
    }
    const pos = [], nor = [], uv = [], idx = []; let L = 0, prev = null, N = null, rows = 0;
    const rowsOf = path.curves.flatMap((c) => { const n = c.isLineCurve3 ? 1 : 12; return [...Array(n + 1)].map((_, i) => [c.getPoint(i / n), c.getTangent(i / n).normalize()]); });
    for (const [p, t] of rowsOf) {                                                   // parallel-transported frame along the run
      if (!N) N = new THREE.Vector3().crossVectors(t, Math.abs(t.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP).normalize(); else N.addScaledVector(t, -N.dot(t)).normalize();
      const B = new THREE.Vector3().crossVectors(t, N); if (prev) L += p.distanceTo(prev); prev = p;
      for (let k = 0; k <= seg; k++) { const a = (k / seg) * 6.28319, n = N.clone().multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a)); pos.push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r); nor.push(n.x, n.y, n.z); uv.push((k / seg) * 6.28 * r, L); }
      if (rows) for (let k = 0; k < seg; k++) { const o = (rows - 1) * (seg + 1) + k, q = o + seg + 1; idx.push(o, o + 1, q, q, o + 1, q + 1); } rows++;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); this.add(mat, g);
    const M = (v) => [v.x, -v.z, v.y];
    for (const c of path.curves) { if (!c.isLineCurve3) continue; const l = c.getLength(), t = c.getTangent(0), ax = M(t); if (l < 0.25) continue; const n = Math.max(1, Math.round(l / band));
      for (let i = 0; i <= n; i++) { const q = c.getPoint(Math.min(0.985, Math.max(0.015, i / n))); this.cyl(bandMat, M(q.clone().addScaledVector(t, -0.02)), M(q.clone().addScaledVector(t, 0.02)), r * 1.025 + 0.003, r * 1.025 + 0.003, seg); }
      if (hangers && Math.abs(t.y) < 0.2) for (let s = hangers / 2; s < l; s += hangers) { const q = c.getPoint(s / l), m = M(q); this.cyl("galv", [m[0], m[1], m[2] + r], [m[0], m[1], ROOF - 1.3], 0.014, 0.014, 6); this.ring("galv", m, ax, r + 0.02, 0.018, 24); } }
    if (flangeEnds) for (const [q, w] of [[rowsOf[0], 1], [rowsOf[rowsOf.length - 1], -1]]) this.flange(M(q[0].clone().addScaledVector(q[1], w * 0.09)), M(q[1]), r);
  }
  valve(c, r, wheel = "red", axis = [0, 0, 1]) {
    const p = (d) => c.map((v, i) => v + axis[i] * d);
    this.lathe("dark", c[0], c[1], this.curve([[0, -r * 1.8], [r * 1.3, -r * 1.3], [r * 1.75, 0], [r * 1.3, r * 1.3], [0, r * 1.8]], 16), 24, c[2]); this.cyl("dark", p(0), p(r * 3.2), r * 0.7, r * 0.55, 16); this.cyl("stainless", p(r * 3), p(r * 5.6), r * 0.18, r * 0.18, 10);
    const w = p(r * 5.4), R = Math.max(0.12, r * 2.2); this.ring(wheel, w, axis, R, R * 0.09, 32); for (let k = 0; k < 3; k++) { const a = (k * Math.PI) / 3, u = axis[2] ? [Math.cos(a), Math.sin(a), 0] : axis[0] ? [0, Math.cos(a), Math.sin(a)] : [Math.cos(a), 0, Math.sin(a)]; this.beam(wheel, w.map((v, i) => v - u[i] * R), w.map((v, i) => v + u[i] * R), R * 0.12); }
  }
  /** Flat sign: centre, facing direction (unit, horizontal), size. */
  sign(name, c, face, w, h) {
    const g = new THREE.PlaneGeometry(w, h), [u0, v0, u1, v1] = this.signs.cell(name), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
    this.add("sign", g, new THREE.Matrix4().compose(V(...c), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), V(...face).normalize()), new THREE.Vector3(1, 1, 1)));
  }
  /** Sign wrapped on a vertical cylinder at heading `ang` (rad, MuJoCo plan view). */
  wrap(name, x, y, r, z, ang, w, h) {
    const th = w / r, g = new THREE.CylinderGeometry(r + 0.008, r + 0.008, h, 20, 1, true, ang + Math.PI / 2 - th / 2, th), [u0, v0, u1, v1] = this.signs.cell(name), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
    this.add("sign", g, new THREE.Matrix4().setPosition(V(x, y, z)));
  }
  gauge(c, face, r = 0.07) { const p = (d) => c.map((v, i) => v + face[i] * d); this.cyl("stainless", p(-0.05), p(0), r, r, 28); this.ring("black", c, face, r, 0.007, 28); const g = this.signs.cell("gauge"); this.sign("gauge", p(0.004), face, r * 1.9, r * 1.9); return g; }
  railing(pts, mat = "yellow", h = 1.05) {
    for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(1, Math.round(L / 1.1)); for (const z of [h, h * 0.52]) this.cyl(mat, [a[0], a[1], a[2] + z], [b[0], b[1], b[2] + z], 0.021, 0.021, 10); this.beam(mat, [a[0], a[1], a[2] + 0.06], [b[0], b[1], b[2] + 0.06], 0.01, 0.1);
      for (let k = 0; k <= n; k++) { const t = k / n, p = a.map((v, j) => v + (b[j] - v) * t); this.cyl(mat, p, [p[0], p[1], p[2] + h], 0.021, 0.021, 10); } }
  }
  ladder(x, y, z0, z1, nx, ny) { const s = 0.21, px = -ny * s, py = nx * s; for (const k of [-1, 1]) this.cyl("yellow", [x + k * px, y + k * py, z0], [x + k * px, y + k * py, z1], 0.02, 0.02, 8); for (let z = z0 + 0.25; z < z1; z += 0.28) this.cyl("galv", [x - px, y - py, z], [x + px, y + py, z], 0.012, 0.012, 6); }

  build(cfg, root) {
    this._shell(cfg); this._reactor(cfg); this._loops(cfg); this._turbine(cfg); this._services(cfg); this._terminal(cfg);
    // merge per material and per 6 x 9 m floor cell, so that off-screen parts of the hall are culled in every pass
    const noShadow = ["wall", "dado", "sheet", "roof", "sign", "lamp", "warm", "glass", "ledG", "ledA"], c = new THREE.Vector3(), d = new THREE.Vector3();
    for (const [mat, list] of this.b) {
      const cells = new Map();
      for (const g of list) { g.computeBoundingBox(); g.boundingBox.getCenter(c); g.boundingBox.getSize(d); const k = d.x > 9 || d.z > 9 ? "long" : `${Math.floor((c.x + 3) / 6)},${c.z > 0 ? 1 : 0}`; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(g); }
      for (const [k, part] of cells) {
        const mesh = new THREE.Mesh(mergeGeometries(part, false), mat === "sign" ? this.signs.material : this.m[mat]); part.forEach((g) => g.dispose());
        mesh.name = `hall_${mat}_${k}`; mesh.receiveShadow = true; mesh.castShadow = !noShadow.includes(mat); mesh.matrixAutoUpdate = false; root.add(mesh);
      }
    }
    const bolt = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1.4, 6), this.m.stainless, this.bolts.length); this.bolts.forEach((M, i) => bolt.setMatrixAt(i, M)); bolt.computeBoundingSphere(); root.add(bolt); this.boltMesh = bolt;
    this.b.clear();
  }

  _shell({ bounds: [X0, X1, Y0, Y1] }) {
    const H = ROOF, W = (n, a, b) => this.box(n, ...a, ...b);
    for (const [y0, y1] of [[Y1, Y1 + 0.3], [Y0 - 0.3, Y0]]) { W("dado", [X0, X1], [y0, y1, 0, 1.5]); W("wall", [X0, X1], [y0, y1, 1.5, 6]); W("sheet", [X0, X1], [y0, y1, 6, H]); }
    for (const [x0, x1] of [[X1, X1 + 0.3], [X0 - 0.3, X0]]) { W("dado", [x0, x1], [Y0, Y1, 0, 1.5]); W("wall", [x0, x1], [Y0, Y1, 1.5, 6]); W("sheet", [x0, x1], [Y0, Y1, 6, H]); }
    W("roof", [X0, X1], [Y0, Y1, H, H + 0.1]);
    for (const y of [Y1 - 0.02, Y0 + 0.02]) { this.box("yellow", X0, X1, y - 0.01, y + 0.01, 1.48, 1.54); this.box("dark", X0, X1, y - 0.02, y + 0.02, 0, 0.12); }
    for (const x of [X0 + 0.02, X1 - 0.02]) { this.box("yellow", x - 0.01, x + 0.01, Y0, Y1, 1.48, 1.54); this.box("dark", x - 0.02, x + 0.02, Y0, Y1, 0, 0.12); }
    const hcol = (x, y, along) => { const w = 0.15, d = 0.17; const f = (a, b, c, e) => (along ? this.box("structural", x + a, x + b, y + c, y + e, 0.02, H - 1.6) : this.box("structural", x + c, x + e, y + a, y + b, 0.02, H - 1.6)); f(-w, w, -d, -d + 0.03); f(-w, w, d - 0.03, d); f(-0.012, 0.012, -d, d); this.box("concrete", x - 0.26, x + 0.26, y - 0.26, y + 0.26, 0, 0.1); this.boltCircle([x, y, 0.11], [0, 0, 1], 0.23, 4, 0.02); };
    const bays = [-2.6, 1.2, 5.2, 9.2, 13.2, 17.2, 20.6];
    for (const x of bays) { hcol(x, Y1 - 0.2, true); hcol(x, Y0 + 0.2, true); } for (const y of [-4.5, 0, 4.5]) hcol(X1 - 0.2, y, false);
    for (const x of bays) {                                                         // roof trusses
      const y0 = Y0 + 0.1, y1 = Y1 - 0.1, z0 = H - 1.45, z1 = H - 0.2, n = 10; for (const z of [z0, z1]) for (const o of [-0.05, 0.05]) this.beam("structural", [x + o, y0, z], [x + o, y1, z], 0.07, 0.1);
      for (let i = 0; i < n; i++) { const a = y0 + ((y1 - y0) * i) / n, b = y0 + ((y1 - y0) * (i + 1)) / n; this.beam("structural", [x, a, i % 2 ? z1 : z0], [x, b, i % 2 ? z0 : z1], 0.06); this.beam("structural", [x, b, z0], [x, b, z1], 0.045); }
    }
    for (let y = Y0 + 1; y < Y1; y += 1.6) this.box("structural", X0, X1, y - 0.03, y + 0.03, H - 0.2, H - 0.02);
    for (const y of [Y1 - 0.62, Y0 + 0.62]) { this.box("structural", X0, X1, y - 0.12, y + 0.12, 9.62, 9.66); this.box("structural", X0, X1, y - 0.012, y + 0.012, 9.25, 9.65); this.box("structural", X0, X1, y - 0.12, y + 0.12, 9.22, 9.26); this.box("stainless", X0, X1, y - 0.03, y + 0.03, 9.66, 9.74); for (const x of bays) this.box("structural", x - 0.08, x + 0.08, Math.min(y, Math.sign(y) * 8.85), Math.max(y, Math.sign(y) * 8.85), 9.0, 9.22); }
    for (const o of [-0.55, 0.55]) this.box("yellow", 3.2 + o - 0.18, 3.2 + o + 0.18, -8.2, 8.2, 9.8, 10.45); for (const y of [-8.35, 8.35]) this.box("yellow", 2.3, 4.1, y - 0.16, y + 0.16, 9.74, 10.3);
    this.box("dark", 2.6, 3.8, -4.1, -2.9, 10.45, 10.95); this.cyl("grey", [2.75, -3.5, 10.75], [3.65, -3.5, 10.75], 0.26, 0.26, 28); for (const o of [-0.09, 0.09]) this.cyl("cable", [3.2 + o, -3.5, 10.5], [3.2 + o, -3.5, 7.35], 0.012, 0.012, 6); this.box("yellow", 3.02, 3.38, -3.62, -3.38, 6.95, 7.4); this.ring("dark", [3.2, -3.5, 6.75], [0, 1, 0], 0.13, 0.035, 24);
    this.sign("stripes", [3.2 - 0.74, 0, 10.1], [-1, 0, 0], 2.4, 0.5);
    // west wall: blast door, personnel door, control-room window
    this.box("structural", X0, X0 + 0.14, -1.9, 1.9, 0, 3.7); this.box("cabinet", X0 + 0.1, X0 + 0.24, -1.65, 1.65, 0.04, 3.45); for (const z of [0.7, 1.7, 2.7]) this.box("grey", X0 + 0.22, X0 + 0.29, -1.65, 1.65, z, z + 0.14); this.box("dark", X0 + 0.24, X0 + 0.26, -0.012, 0.012, 0.04, 3.45);
    this.sign("stripes", [X0 + 0.15, 0, 3.58], [1, 0, 0], 3.7, 0.2); this.sign("trefoil", [X0 + 0.3, -0.85, 2.25], [1, 0, 0], 0.55, 0.55); this.sign("radiation", [X0 + 0.3, 0.85, 2.25], [1, 0, 0], 1.0, 0.5); this.sign("exit", [X0 + 0.2, 0, 4.0], [1, 0, 0], 0.7, 0.35); this.sign("hall", [X0 + 0.03, 0, 4.75], [1, 0, 0], 3.8, 0.95);
    this.box("dark", X0, X0 + 0.12, 3.0, 8.0, 3.4, 5.4);  for (const y of [4.3, 5.5, 6.7]) this.box("dark", X0 + 0.1, X0 + 0.18, y - 0.04, y + 0.04, 3.5, 5.3);
    this.sign("unit3", [X1 - 0.03, 0, 7.4], [-1, 0, 0], 8, 2); for (const y of [-6.8, 6.8]) this.sign("trefoil", [X1 - 0.03, y, 4.6], [-1, 0, 0], 1.3, 1.3);
    this.sign("radiation", [6.9, Y1 - 0.02, 2.5], [0, -1, 0], 1.3, 0.65); this.sign("contam", [-0.7, Y0 + 0.02, 2.2], [0, 1, 0], 1.2, 0.6); this.sign("contam", [15.3, Y1 - 0.02, 2.5], [0, -1, 0], 1.3, 0.65);
    this.lampPos = []; for (const x of [-0.7, 3.2, 7.2, 11.2, 15.2, 19.0]) for (const y of [-4.6, 4.6]) this.lampPos.push([x, y, 9.3]);
    for (const [x, y, z] of this.lampPos) { this.cyl("cable", [x, y, z + 0.45], [x, y, H - 0.2], 0.012, 0.012, 6); this.lathe("dark", x, y, [[0.1, 0.5], [0.12, 0.3], [0.2, 0.24], [0.4, 0.02], [0.42, 0], [0.4, 0.0], [0.19, 0.2], [0, 0.22]].reverse(), 32, z); this.cyl("lamp", [x, y, z + 0.05], [x, y, z + 0.07], 0.34, 0.34, 32); }
  }

  _reactor({ reactor: [x, y, r] }) {
    this.pad("concrete", x, y, 3.4, 0.5, 96); this.lathe("yellow", x, y, [[3.3, 0.502], [3.402, 0.502], [3.402, 0.42]].reverse(), 96);
    this.lathe("shield", x, y, [[r, 0.5], [r, 4.15], [r - 0.08, 4.25], [1.7, 4.25]], 96); for (const z of [0.9, 1.9, 3.5]) this.ring("structural", [x, y, z], [0, 0, 1], r + 0.005, 0.045, 96);
    this.wrap("trefoil", x, y, r, 2.65, Math.PI, 0.85, 0.85); this.wrap("radiation", x, y, r, 2.65, Math.PI - 0.62, 1.2, 0.6); this.wrap("trefoil", x, y, r, 2.65, -Math.PI / 2, 0.85, 0.85); this.wrap("trefoil", x, y, r, 2.65, Math.PI / 2.3, 0.85, 0.85); this.wrap("trefoil", x, y, r, 2.65, 0, 0.85, 0.85);
    // vessel, closure head with studs, control-rod drives, seismic ring
    this.lathe("clad", x, y, [[1.72, 4.0], [1.72, 5.05], [2.02, 5.1], [2.02, 5.42]], 96); this.lathe("stainless", x, y, [[2.02, 5.45], [2.02, 5.75], [1.72, 5.8], [1.6, 6.05], [1.32, 6.45], [0.9, 6.75], [0.45, 6.9], [0, 6.94]], 96); this.boltCircle([x, y, 5.84], [0, 0, 1], 1.88, 44, 0.055); this.boltCircle([x, y, 5.05], [0, 0, 1], 1.88, 44, 0.05);
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const d = Math.hypot(i, j); if (d > 3.2) continue; const a = x + i * 0.3, b = y + j * 0.3, z = 6.95 - d * 0.11; this.cyl("stainless", [a, b, z], [a, b, 8.0], 0.05, 0.05, 12); this.cyl("dark", [a, b, 7.35], [a, b, 7.75], 0.085, 0.085, 12); this.cyl("clad", [a, b, 8.0], [a, b, 8.7], 0.065, 0.065, 12); }
    this.ring("yellow", [x, y, 8.3], [0, 0, 1], 1.22, 0.05, 64); for (let k = 0; k < 6; k++) { const a = k * 1.047; this.beam("yellow", [x + 1.22 * Math.cos(a), y + 1.22 * Math.sin(a), 8.3], [x + 1.7 * Math.cos(a), y + 1.7 * Math.sin(a), 5.85], 0.06); }
    // service gallery
    this.lathe("tread", x, y, [[r - 0.02, 4.12], [3.15, 4.12], [3.15, 4.2], [r - 0.02, 4.2]], 96); for (let k = 0; k < 16; k++) { const a = (k / 16) * 6.2832, c = Math.cos(a), s = Math.sin(a), n = ((k + 1) / 16) * 6.2832; this.beam("structural", [x + r * c, y + r * s, 3.5], [x + 3.05 * c, y + 3.05 * s, 4.1], 0.06); this.railing([[x + 3.1 * c, y + 3.1 * s, 4.2], [x + 3.1 * Math.cos(n), y + 3.1 * Math.sin(n), 4.2]]); }
    const L = 2.5; this.ladder(x + 2.52 * Math.cos(L), y + 2.52 * Math.sin(L), 0.5, 4.2, Math.cos(L), Math.sin(L));
  }

  _loops(cfg) {
    const [R] = cfg.reactor;
    cfg.steam_generators.forEach(([x, y], i) => {
      const s = Math.sign(y);
      this.pad("concrete", x, y, 1.3, 0.28); for (let k = 0; k < 8; k++) { const a = k * 0.785; this.box("structural", x + 1.02 * Math.cos(a) - 0.06, x + 1.02 * Math.cos(a) + 0.06, y + 1.02 * Math.sin(a) - 0.06, y + 1.02 * Math.sin(a) + 0.06, 0.28, 1.0); }
      this.lathe("clad", x, y, [[0, 0.72], [0.55, 0.76], [0.92, 0.95], [1.02, 1.25], [1.02, 5.1], [1.25, 5.75], [1.25, 7.7], [1.1, 8.15], [0.7, 8.45], [0.34, 8.55], [0, 8.56]], 72);
      for (const z of [1.35, 2.35, 3.35, 4.35, 5.05]) this.ring("stainless", [x, y, z], [0, 0, 1], 1.022, 0.02, 72); for (const z of [5.8, 6.7, 7.65]) this.ring("stainless", [x, y, z], [0, 0, 1], 1.252, 0.022, 72); this.ring("structural", [x, y, 1.02], [0, 0, 1], 1.04, 0.06, 64);
      for (let k = 0; k < 12; k++) { const a = k * 0.5236 + 0.2; this.beam("stainless", [x + 1.022 * Math.cos(a), y + 1.022 * Math.sin(a), 1.3], [x + 1.022 * Math.cos(a), y + 1.022 * Math.sin(a), 5.1], 0.03, 0.02); }
      this.wrap(i ? "sgb" : "sga", x, y, 1.02, 3.8, -s * 1.9, 1.0, 0.5); this.wrap("hot", x, y, 1.02, 1.95, -s * 1.5, 0.6, 0.3); this.wrap(i ? "sgb" : "sga", x, y, 1.25, 7.18, Math.PI, 1.3, 0.65); this.ladder(x - 1.12, y, 0.3, 7.7, -1, 0);
      this.flange([x - 0.72, y - s * 0.78, 1.7], [-0.68, -s * 0.73, 0], 0.2, "structural");this.gauge([x - 0.55, y - s * 0.95, 1.5], [-0.5, -s * 0.866, 0]);
      // hot leg, crossover to the pump, cold leg
      const q = cfg.pumps[i]; this.pipe("clad", [[R - 1.9, s * 1.0, 2.85], [8.35, s * 3.6, 2.85], [7.55, s * 5.1, 2.85]], 0.34, { band: 0.9, bandMat: "red" }); this.pipe("clad", [[7.75, s * 5.2, 1.95], [8.45, s * 4.2, 1.95], [q[0], q[1], 1.95]], 0.28, { band: 0.7, bandMat: "blue" }); this.pipe("clad", [[q[0], q[1], 1.95], [R - 1.6, s * 1.5, 1.95]], 0.28, { band: 0.6, bandMat: "blue" });
      // main steam line and feedwater
      const w = s * 8.0; this.pipe("clad", i ? [[x, y, 8.4], [x, y, 9.0], [x, w, 9.0], [19.2, w, 9.0], [19.2, w, 5.4], [19.2, -5.0, 5.4], [19.2, -5.0, 2.7]] : [[x, y, 8.4], [x, y, 9.0], [x, w, 9.0], [19.2, w, 9.0], [19.2, w, 5.8], [19.2, -1.2, 5.8], [19.2, -1.2, 2.7]], 0.27, { band: 1.5, bandMat: "yellow" }); this.valve([x + 3.4, w, 9.0], 0.3, "red", [0, 0, -1]);
      this.pipe("green", [[x - 1.2, y, 5.9], [x - 1.8, y, 5.9], [x - 1.8, s * 8.55, 5.9], [x - 1.8, s * 8.55, 2.2], [X_WALL, s * 8.55, 2.2]], 0.13, { band: 1.4, bandMat: "stainless" });
      // coolant pump: volute, stand, finned motor
      const [px, py] = q; this.pad("concrete", px, py, 0.68, 0.3); for (let k = 0; k < 4; k++) { const a = k * 1.571 + 0.785; this.cyl("structural", [px + 0.52 * Math.cos(a), py + 0.52 * Math.sin(a), 0.3], [px + 0.44 * Math.cos(a), py + 0.44 * Math.sin(a), 1.7], 0.05, 0.05, 12); }
      this.lathe("dark", px, py, this.curve([[0, 1.3], [0.3, 1.36], [0.53, 1.6], [0.6, 1.95], [0.52, 2.25], [0.37, 2.42], [0.36, 2.5]]), 48); this.flange([px, py, 2.52], [0, 0, 1], 0.34); this.lathe("grey", px, py, [[0.3, 2.58], [0.3, 2.85], [0.47, 2.9], [0.47, 2.98]], 40);
      this.lathe("green", px, py, [[0.44, 2.95], [0.44, 3.95], [0.38, 4.05], [0.36, 4.25], [0.2, 4.32], [0, 4.33]], 48); for (let k = 0; k < 36; k++) { const a = k * 0.17453; this.beam("green", [px + 0.465 * Math.cos(a), py + 0.465 * Math.sin(a), 3.02], [px + 0.465 * Math.cos(a), py + 0.465 * Math.sin(a), 3.9], 0.012, 0.012); }
      this.box("dark", px - 0.62, px - 0.4, py - 0.13, py + 0.13, 3.2, 3.6); this.wrap(i ? "rcpb" : "rcpa", px, py, 0.6, 1.95, i ? -2.0 : 2.0, 0.44, 0.22); this.gauge([px - 0.3, py - s * 0.52, 2.72], [-0.5, -s * 0.866, 0], 0.06);
    });
    const [px, py] = cfg.pressurizer;
    this.pad("concrete", px, py, 0.92, 0.25); this.lathe("structural", px, py, [[0.84, 0.25], [0.78, 1.3]], 48); this.lathe("clad", px, py, [[0.3, 0.95], [0.62, 1.1], [0.84, 1.45], [0.84, 5.9], [0.72, 6.3], [0.42, 6.58], [0, 6.66]], 64); for (const z of [1.6, 2.7, 3.8, 4.9, 5.8]) this.ring("stainless", [px, py, z], [0, 0, 1], 0.842, 0.018, 64);
    this.wrap("prz", px, py, 0.84, 3.2, -2.2, 0.9, 0.45); this.wrap("hot", px, py, 0.84, 1.95, -2.2, 0.56, 0.28); this.ladder(px + 0.93, py, 0.3, 6.2, 1, 0); for (const a of [0.5, 2.4, 4.4]) { this.pipe("stainless", [[px + 0.3 * Math.cos(a), py + 0.3 * Math.sin(a), 6.5], [px + 0.3 * Math.cos(a), py + 0.3 * Math.sin(a), 7.1], [px + 0.8 * Math.cos(a), py + 0.8 * Math.sin(a), 7.1], [px + 0.8 * Math.cos(a), py + 0.8 * Math.sin(a), 6.6]], 0.06); this.valve([px + 0.3 * Math.cos(a), py + 0.3 * Math.sin(a), 6.85], 0.07); }
    this.pipe("clad", [[R + 1.4, 1.2, 3.55], [14.9, 3.1, 3.55], [15.45, 4.8, 3.55]], 0.2, { band: 0.8, bandMat: "red" });
    // shields: framed cast concrete with lifting lugs
    cfg.shields.forEach(([x0, x1, y0, y1], i) => { this.box("shield", x0, x1, y0, y1, 0.0, 3.2); this.box("structural", x0 - 0.03, x1 + 0.03, y0 - 0.03, y1 + 0.03, 3.2, 3.3); this.box("structural", x0 - 0.04, x1 + 0.04, y0 - 0.04, y1 + 0.04, 0, 0.16); for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) this.box("structural", x - 0.04, x + 0.04, y - 0.04, y + 0.04, 0.1, 3.25);
      for (let y = y0 + 1.0; y < y1 - 0.5; y += 1.0) for (const x of [x0, x1]) this.box("dark", x - 0.006, x + 0.006, y - 0.008, y + 0.008, 0.16, 3.2); for (const y of [y0 + 0.5, y1 - 0.5]) this.ring("yellow", [(x0 + x1) / 2, y, 3.36], [1, 0, 0], 0.09, 0.02, 20);
      const c = (y0 + y1) / 2; this.sign("radiation", [x0 - 0.012, c, 2.1], [-1, 0, 0], 1.3, 0.65); this.sign("radiation", [x1 + 0.012, c, 2.1], [1, 0, 0], 1.3, 0.65); this.sign("shield", [x0 - 0.012, c, 1.45], [-1, 0, 0], 0.6, 0.3); for (const [x, f] of [[x0 - 0.015, -1], [x1 + 0.015, 1]]) this.sign("stripes", [x, c, 2.98], [f, 0, 0], Math.min(2.4, y1 - y0 - 0.2), 0.16); });
    // the six leaking stations: riser, bolted flange at the leak, valve, gauge, tie-in overhead
    const tie = { L1: [[7.2, 3.9, 2.45], [8.1, 3.95, 2.62]], L2: [[10.4, -4.1, 1.95], [9.6, -3.4, 1.95]], L3: [[16.0, 2.8, 2.6], [15.55, 5.0, 2.6]], L4: [[14.35, -6.3, 3.3], [14.35, -8.95, 3.3]], L5: [[4.4, 6.9, 3.4], [4.4, 8.95, 3.4]], L6: [[18.4, 5.4, 3.3], [18.4, 8.95, 3.3]] };
    for (const c of cfg.candidates) {
      this.pipe("stainless", [[c.x, c.y, 0.02], ...tie[c.id]], 0.075, { band: 5 }); this.flange([c.x, c.y, 0.06], [0, 0, 1], 0.08, "dark"); this.flange([c.x, c.y, c.z], [0, 0, 1], 0.075, "galv"); this.valve([c.x, c.y, c.z + 0.42], 0.075, "red", [0, -1, 0]); const h = Math.hypot(c.dir[0], c.dir[1]) || 1, f = [c.dir[0] / h, c.dir[1] / h, 0]; this.gauge([c.x - f[1] * 0.16, c.y + f[0] * 0.16, c.z + 0.2], f, 0.055); this.cyl("stainless", [c.x - f[1] * 0.14, c.y + f[0] * 0.14, c.z + 0.2], [c.x, c.y, c.z + 0.2], 0.012, 0.012, 8);
    }
    this.sign("v17", [14.35 + 0.1, -6.3, 1.95], [1, 0, 0], 0.3, 0.15);
  }

  _turbine() {
    const x = 19.2, z = 1.75, A = [0, 1, 0];
    this.box("concrete", 17.8, 20.6, -6.9, 3.9, 0, 0.7); this.box("yellow", 17.79, 17.86, -6.91, 3.91, 0.62, 0.705); this.box("structural", 18.1, 20.3, -6.6, 0.2, 0.7, 0.95); this.sign("tg3", [17.785, -1.6, 0.36], [-1, 0, 0], 1.4, 0.35);
    const casing = this.curve([[0.25, 0], [0.55, 0.02], [0.68, 0.3], [0.8, 0.55], [0.8, 1.5], [0.66, 1.7], [0.7, 2.0], [0.95, 2.4], [1.18, 3.0], [1.2, 3.6], [1.2, 4.4], [1.05, 5.1], [0.72, 5.55], [0.36, 5.75], [0.3, 6.2], [0.3, 7.4]], 90);
    this.lathe("grey", x, -6.6, casing, 72, z, A); this.cyl("dark", [x, -6.62, z], [x, -6.9, z], 0.26, 0.26, 28); this.box("dark", x - 0.4, x + 0.4, -6.95, -6.62, 0.95, 1.6);
    const radius = (y) => casing.reduce((q, c) => (Math.abs(c[1] - 6.6 - y) < Math.abs(q[1] - 6.6 - y) ? c : q))[0];
    for (const y of [-5.95, -5.2, -3.7, -3.2, -2.6, -2.1]) this.ring("structural", [x, y, z], A, radius(y) + 0.005, 0.035, 72);
    for (const sx of [-1, 1]) { this.box("structural", x + sx * 1.24 - 0.09, x + sx * 1.24 + 0.09, -3.7, -1.2, z - 0.05, z + 0.05); for (let y = -3.6; y < -1.2; y += 0.2) this.boltCircle([x + sx * 1.26, y, z + 0.07], [0, 0, 1], 0.001, 1, 0.032); this.box("structural", x + sx * 0.86 - 0.07, x + sx * 0.86 + 0.07, -6.1, -5.1, z - 0.05, z + 0.05); for (let y = -6.0; y < -5.1; y += 0.17) this.boltCircle([x + sx * 0.88, y, z + 0.07], [0, 0, 1], 0.001, 1, 0.028); }
    this.pipe("clad", [[x, -5.55, 2.4], [x, -5.55, 3.35], [x, -2.4, 3.35], [x, -2.4, 2.8]], 0.24, { band: 0.7 });
    // generator
    this.box("structural", 18.15, 20.25, 0.6, 3.7, 0.7, 0.95); this.box("blue", 18.3, 20.1, 0.75, 3.35, 0.95, 2.35); this.lathe("blue", x, 0.75, [[0, 0], [0.9, 0], [0.9, 2.6], [0, 2.6]], 48, 2.0, A); for (let y = 0.95; y < 3.3; y += 0.13) { this.ring("dark", [x, y, 2.0], A, 0.905, 0.012, 48); this.box("dark", 18.285, 18.3, y - 0.012, y + 0.012, 1.0, 2.0); } this.cyl("dark", [x, 3.3, z], [x, 3.75, z], 0.36, 0.3, 32); this.sign("voltage", [18.28, 2.0, 1.45], [-1, 0, 0], 0.8, 0.4);
    this.railing([[17.86, -6.85, 0.7], [17.86, 0.4, 0.7]]);
  }

  _services(cfg) {
    const [X0, X1, Y0, Y1] = cfg.bounds, cw = cfg.catwalk;
    // cable trays and cables
    for (const [y, z] of [[Y1 - 0.45, 5.2], [Y1 - 0.45, 5.6], [Y0 + 0.45, 5.4]]) { for (const o of [-0.2, 0.2]) this.box("galv", X0 + 0.3, X1 - 0.3, y + o - 0.008, y + o + 0.008, z, z + 0.09); for (let x = X0 + 0.4; x < X1 - 0.3; x += 0.3) this.box("galv", x - 0.015, x + 0.015, y - 0.2, y + 0.2, z, z + 0.015); for (let k = 0; k < 7; k++) this.cyl(k % 3 ? "cable" : "dark", [X0 + 0.3, y - 0.15 + k * 0.05, z + 0.04], [X1 - 0.3, y - 0.15 + k * 0.05, z + 0.04], 0.022, 0.022, 7); }
    // small-bore pipe rack on the north wall, conduits on the south wall
    [["stainless", 0.09, 3.9], ["green", 0.075, 4.2], ["red", 0.06, 4.44], ["blue", 0.07, 4.66]].forEach(([m, r, z]) => this.pipe(m, [[X0 + 0.1, Y1 - 0.34, z], [X1 - 0.1, Y1 - 0.34, z]], r, { band: 2.2, seg: 16 })); for (const x of [-0.7, 3.2, 7.2, 11.2, 15.2, 19]) this.box("galv", x - 0.03, x + 0.03, Y1 - 0.5, Y1, 3.72, 3.78);
    for (let k = 0; k < 4; k++) this.cyl("galv", [X0 + 0.1, Y0 + 0.06, 2.9 + k * 0.09], [X1 - 0.1, Y0 + 0.06, 2.9 + k * 0.09], 0.022, 0.022, 8);
    for (const [x, y, s] of [[3.6, Y0 + 0.1, 1], [-1.9, Y0 + 0.1, 1], [18.8, Y1 - 0.1, -1], [8.4, Y1 - 0.1, -1]]) { this.box("cabinet", x - 0.22, x + 0.22, Math.min(y, y + s * 0.16) - 0.05, Math.max(y, y + s * 0.16), 1.3, 1.95); this.box("ledG", x - 0.13, x - 0.1, y + s * 0.158, y + s * 0.166, 1.85, 1.88); this.cyl("galv", [x, y - 0.02, 1.95], [x, y - 0.02, 2.95], 0.018, 0.018, 8); }
    // switchgear
    cfg.cabinets.forEach((c) => { const n = Math.round((c.x1 - c.x0) / 0.8), w = (c.x1 - c.x0) / n; this.box("dark", c.x0, c.x1, c.y0 + 0.04, c.y1, 0, 0.1); for (let k = 0; k < n; k++) { const a = c.x0 + k * w; this.box("cabinet", a + 0.008, a + w - 0.008, c.y0 + 0.03, c.y1, 0.1, c.h); this.box("cabinet", a + 0.03, a + w - 0.03, c.y0 + 0.01, c.y0 + 0.04, 0.16, c.h - 0.06); this.box("black", a + w - 0.12, a + w - 0.09, c.y0 - 0.015, c.y0 + 0.01, 1.0, 1.22); for (let v = 0; v < 6; v++) this.box("dark", a + 0.14, a + w - 0.14, c.y0 + 0.004, c.y0 + 0.012, 0.3 + v * 0.05, 0.315 + v * 0.05); this.sign("panel", [a + w / 2, c.y0 + 0.004, 1.72], [0, -1, 0], 0.5, 0.25); this.box("ledG", a + 0.12, a + 0.15, c.y0 - 0.002, c.y0 + 0.01, 2.03, 2.06); if (k % 2) this.box("ledA", a + 0.2, a + 0.23, c.y0 - 0.002, c.y0 + 0.01, 2.03, 2.06); this.cyl("cable", [a + w / 2, c.y1 - 0.2, c.h], [a + w / 2, c.y1 - 0.35, 5.2], 0.04, 0.04, 8); } this.sign("voltage", [c.x0 + w / 2, c.y0 + 0.004, 1.35], [0, -1, 0], 0.44, 0.22); });
    // catwalk, columns, stair
    this.box("tread", cw.x0, cw.x1, cw.y0, cw.y1, cw.z - 0.04, cw.z); for (const y of [cw.y0, cw.y1]) this.box("structural", cw.x0, cw.x1, y - 0.04, y + 0.04, cw.z - 0.2, cw.z); for (let x = cw.x0 + 0.5; x < cw.x1; x += 1) this.box("structural", x - 0.03, x + 0.03, cw.y0, cw.y1, cw.z - 0.14, cw.z - 0.04);
    for (const x of cw.columns) { this.box("structural", x - 0.07, x + 0.07, cw.y1 - 0.12, cw.y1 + 0.02, 0, cw.z - 0.2); this.box("yellow", x - 0.075, x + 0.075, cw.y1 - 0.125, cw.y1 + 0.025, 0.02, 1.0); this.beam("structural", [x, cw.y1 - 0.05, cw.z - 0.9], [x + 0.7, cw.y1 - 0.05, cw.z - 0.2], 0.06); }
    this.railing([[cw.x0, cw.y1, cw.z], [cw.x1, cw.y1, cw.z], [cw.x1, cw.y0, cw.z]]); const yc = (cw.y0 + cw.y1) / 2, n = 19; for (const y of [yc - 0.5, yc + 0.5]) { this.beam("structural", [cw.stair_x, y, 0.05], [cw.x0, y, cw.z - 0.05], 0.05, 0.22); this.railing([[cw.stair_x, y, 0.05], [cw.x0, y, cw.z]]); } for (let k = 1; k <= n; k++) { const t = k / (n + 1), x = cw.stair_x + (cw.x0 - cw.stair_x) * t; this.box("tread", x - 0.13, x + 0.13, yc - 0.48, yc + 0.48, cw.z * t - 0.03, cw.z * t); }
    // extinguishers and hose reel
    for (const [x, y, f] of [[3.0, Y1 - 0.14, -1], [10.4, Y1 - 0.14, -1], [-2.86, 2.5, 0], [-2.86, -2.5, 0]]) { this.lathe("red", x, y, [[0, 0.6], [0.085, 0.62], [0.085, 1.08], [0.05, 1.16], [0.025, 1.2]], 24); this.cyl("black", [x, y, 1.18], [x, y, 1.27], 0.03, 0.02, 12); if (f) this.sign("exit", [x, Y1 - 0.02, 1.9], [0, -1, 0], 0.01, 0.01); }
    for (const [x, y] of [[-2.7, 8.6, 0], [20.6, 8.6, 0]]) this.cyl("red", [x, y, 0], [x, y, 5.9], 0.06, 0.06, 14);
  }

  _terminal({ terminal: [x, y] }) {
    this.box("dark", x - 0.86, x + 0.86, y - 0.4, y + 0.36, 0, 0.1); this.box("cabinet", x - 0.92, x + 0.92, y - 0.43, y + 0.3, 0.1, 0.86); for (const o of [-0.46, 0, 0.46]) { this.box("grey", x + o - 0.21, x + o + 0.21, y + 0.29, y + 0.32, 0.18, 0.78); this.box("black", x + o + 0.12, x + o + 0.16, y + 0.32, y + 0.345, 0.45, 0.6); }
    this.box("dark", x - 0.95, x + 0.95, y - 0.45, y + 0.45, 0.86, 0.92); const tilt = new THREE.Euler(0.22, 0, 0); this.box("black", x - 0.3, x + 0.3, y + 0.1, y + 0.32, 0.935, 0.955, tilt); for (let r = 0; r < 4; r++) for (let k = 0; k < 13; k++) this.box("grey", x - 0.275 + k * 0.043, x - 0.24 + k * 0.043, y + 0.125 + r * 0.045, y + 0.16 + r * 0.045, 0.955 + (3 - r) * 0.008 - 0.004, 0.963 + (3 - r) * 0.008, tilt);
    this.box("cabinet", x + 0.4, x + 0.88, y + 0.02, y + 0.36, 0.92, 0.98, tilt); for (let k = 0; k < 5; k++) for (let r = 0; r < 2; r++) this.cyl(["ledG", "red", "ledA", "yellow", "blue"][k], [x + 0.46 + k * 0.09, y + 0.12 + r * 0.12, 0.98 - r * 0.02], [x + 0.46 + k * 0.09, y + 0.12 + r * 0.12, 1.01 - r * 0.02], 0.02, 0.02, 14);
    for (const o of [-0.42, 0.42]) { this.box("black", x + o - 0.38, x + o + 0.38, y - 0.2, y - 0.14, 1.12, 1.62); this.box("dark", x + o - 0.05, x + o + 0.05, y - 0.26, y - 0.2, 0.92, 1.4); this.box("dark", x + o - 0.15, x + o + 0.15, y - 0.3, y - 0.05, 0.92, 0.935); }
    this.lathe("white", x - 0.62, y + 0.2, [[0, 0.92], [0.035, 0.92], [0.04, 1.02], [0.034, 1.02], [0.03, 0.94], [0, 0.94]], 20); this.cyl("dark", [x - 1.25, y + 0.35, 0], [x - 1.25, y + 0.35, 1.95], 0.04, 0.04, 16); this.cyl("dark", [x - 1.25, y + 0.35, 0], [x - 1.25, y + 0.35, 0.03], 0.16, 0.16, 24);
  }
}
const X_WALL = -2.9;
