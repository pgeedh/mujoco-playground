// Geometry for the lab: a static-geometry builder (merged per material) and the detailed labware that rides on MuJoCo bodies.
// Positions are MuJoCo coordinates (z up); V() converts. Local geometry is three.js (y up).
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import * as T from "./textures.js";

export const V = (x, y, z) => new THREE.Vector3(x, z, -y);

/** Collects static parts and merges them into one mesh per material. */
export class Builder {
  constructor() { this.parts = new Map(); }
  add(mat, geo, pos = [0, 0, 0], rot = null) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
    g.applyMatrix4(new THREE.Matrix4().compose(V(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot || [0, 0, 0]))), new THREE.Vector3(1, 1, 1)));
    if (!this.parts.has(mat)) this.parts.set(mat, []); this.parts.get(mat).push(g); return this;
  }
  /** Box by MuJoCo-style full sizes (x, y, z) with an optional edge radius. */
  box(mat, size, pos, r = 0, rot = null) { return this.add(mat, r ? new RoundedBoxGeometry(size[0], size[2], size[1], 2, r) : new THREE.BoxGeometry(size[0], size[2], size[1]), pos, rot); }
  cyl(mat, r, h, pos, rot = null, seg = 32, r2 = r) { return this.add(mat, new THREE.CylinderGeometry(r2, r, h, seg), pos, rot); }
  build(parent, { cast = true } = {}) {
    for (const [mat, gs] of this.parts) { const m = new THREE.Mesh(mergeGeometries(gs), mat); m.castShadow = cast && !mat.transparent; m.receiveShadow = true; parent.add(m); }
    this.parts.clear();
  }
}
const LABEL = 2.35;                                           // label start angle: text faces up and toward the operator
const lathe = (pts, seg = 48) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(...p)), seg);
const mesh = (geo, mat, parent, { cast = true, order = 0 } = {}) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; m.renderOrder = order; parent.add(m); return m; };
export const std = (p) => new THREE.MeshPhysicalMaterial(p);
const clear = (p) => std({ color: 0xf2f7f8, transparent: true, opacity: 0.22, roughness: 0.12, metalness: 0, ior: 1.49, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.4, ...p });

/** 50 mL conical centrifuge tube lying along +x (cap end +x) with a clipped liquid volume. */
export function buildTube(body, i, capColor) {
  const root = new THREE.Group(); root.rotation.z = -Math.PI / 2; body.add(root);          // lathe axis y -> body x
  const R = 0.015, r = 0.0137, L = 0.056;
  mesh(lathe([[0.0005, -L], [0.003, -L], [R - 0.0002, -L + 0.0135], [R, -L + 0.016], [R, L - 0.004], [R + 0.0012, L - 0.003], [R + 0.0012, L]]), clear({ color: 0xe9f1f3, opacity: 0.16, roughness: 0.22, side: THREE.FrontSide }), root, { cast: false, order: 3 });
  // ribbed cap
  const pts = [], N = 180; for (let k = 0; k < N; k++) { const a = (k / N) * Math.PI * 2, q = R + 0.0019 + 0.0005 * Math.sign(Math.sin(a * 45)); pts.push(new THREE.Vector2(Math.cos(a) * q, Math.sin(a) * q)); }
  const cap = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.0115, bevelEnabled: true, bevelSize: 0.0008, bevelThickness: 0.0008, bevelSegments: 2 }); cap.rotateX(-Math.PI / 2); cap.translate(0, L - 0.0018, 0);
  mesh(cap, std({ color: capColor, roughness: 0.42, clearcoat: 0.2 }), root);
  // label wraps 60% of the circumference; graduations printed on the clear side
  mesh(new THREE.CylinderGeometry(R + 0.00025, R + 0.00025, 0.052, 40, 1, true, 0, Math.PI * 0.95).rotateY(LABEL), std({ map: rot90(T.tubeLabel(i)), roughness: 0.65, side: THREE.DoubleSide }), root).position.y = 0.006;
  const grad = T.canvasTexture(128, 512, (g) => { g.fillStyle = "#1d4f9e"; for (let k = 0; k < 24; k++) g.fillRect(20, 14 + k * 20.5, k % 5 ? 30 : 58, 4); g.font = "bold 24px Arial"; for (let k = 0; k < 5; k++) g.fillText(String(50 - k * 10), 84, 24 + k * 102); });
  mesh(new THREE.CylinderGeometry(R + 0.0002, R + 0.0002, 0.075, 12, 1, true, 0, 0.75)  .rotateY(LABEL + Math.PI * 0.95 + 0.25), new THREE.MeshBasicMaterial({ map: grad, transparent: true, side: THREE.DoubleSide, depthWrite: false }), root, { cast: false, order: 4 });
  // Liquid: the inner volume, clipped by the free surface. Back faces are lit flat so the cut reads as the liquid surface.
  const plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0), liq = lathe([[0.0002, -L + 0.0012], [0.0025, -L + 0.0012], [r, -L + 0.0145], [r, L - 0.002], [0.0002, L - 0.002]]);
  const body2 = std({ color: 0xb8123c, transparent: true, opacity: 0.9, roughness: 0.08, emissive: 0x3a0410, emissiveIntensity: 0.4, clippingPlanes: [plane], depthWrite: true });
  const top = new THREE.MeshBasicMaterial({ color: 0x9c1f42, side: THREE.BackSide, clippingPlanes: [plane] });
  const back = mesh(liq, top, root, { cast: false, order: 1 }), front = mesh(liq, body2, root, { cast: false, order: 2 }); front.userData.noAO = back.userData.noAO = true;
  return { body, root, plane, liquid: [back, front] };
}
const rot90 = (t) => { t.center.set(0.5, 0.5); t.rotation = Math.PI / 2; return t; };

export function buildRack(body, tubeYs) {
  const white = std({ color: 0xe9ebea, roughness: 0.5, clearcoat: 0.15 }), b = new Builder();
  b.box(white, [0.14, 0.34, 0.010], [0, 0, 0.005], 0.002);
  for (const x of [-0.043, 0.043]) {                                 // saddle combs
    const s = new THREE.Shape(); s.moveTo(-0.165, 0.009); s.lineTo(0.165, 0.009); s.lineTo(0.165, 0.027);
    for (const y of [...tubeYs].reverse()) { const h = 0.027 - 0.031, w = Math.sqrt(0.0157 ** 2 - h * h), a = Math.atan2(h, w); s.lineTo(y + w, 0.027); s.absarc(y, 0.031, 0.0157, a, -Math.PI - a, true); }
    s.lineTo(-0.165, 0.027); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.0065, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0006, bevelSegments: 2, curveSegments: 24 });
    g.translate(0, 0, -0.00325); g.rotateY(Math.PI / 2); b.add(white, g, [x, 0, 0]);
  }
  b.build(body);
  const d = mesh(new THREE.PlaneGeometry(0.16, 0.022), new THREE.MeshStandardMaterial({ map: T.textDecal("COLD ROOM RACK 04", { w: 1024, h: 140, bg: "#1f5e92", size: 84 }), roughness: 0.6 }), body, { cast: false }); d.rotation.set(-Math.PI / 2, 0, Math.PI / 2); d.position.set(0.061, 0.0103, 0);
}

export function buildCase(caseBody, lidBody, { hx, hy, h }) {
  const red = std({ color: 0xa8120f, roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.4 }), foam = std({ color: 0x1c1d20, roughness: 0.97 }), rubber = std({ color: 0x0c0c0d, roughness: 0.8 }), steel = std({ color: 0xc9cdd1, metalness: 1, roughness: 0.28 });
  const b = new Builder(), t = 0.010;
  b.box(foam, [hx * 2 - 0.02, hy * 2 - 0.02, 0.011], [0, 0, 0.0065]);
  for (const s of [-1, 1]) {
    b.box(red, [hx * 2, t, h], [0, s * (hy - t / 2), h / 2], 0.004); b.box(red, [t, hy * 2, h], [s * (hx - t / 2), 0, h / 2], 0.004);
    b.box(rubber, [hx * 2 - 0.006, 0.003, 0.003], [0, s * (hy - t / 2), h], 0); b.box(rubber, [0.003, hy * 2 - 0.006, 0.003], [s * (hx - t / 2), 0, h], 0);
    for (const x of [-0.07, 0, 0.07]) if (s > 0 || x) b.box(red, [0.012, 0.006, h - 0.012], [x * 1.42, s * (hy + 0.002), h / 2], 0.002);       // moulded ribs
    b.box(steel, [0.026, 0.006, 0.030], [s * 0.066, -hy - 0.003, h - 0.018], 0.002); b.box(steel, [0.018, 0.005, 0.012], [s * 0.066, -hy - 0.007, h - 0.010], 0.002);   // draw latches
    b.cyl(steel, 0.0035, 0.05, [s * 0.07, hy + 0.003, h + 0.001], [0, 0, Math.PI / 2], 16);                                                    // hinge barrels
  }
  b.build(caseBody);
  const lab = mesh(new THREE.PlaneGeometry(0.128, 0.0525), new THREE.MeshStandardMaterial({ map: T.caseLabel(), roughness: 0.55 }), caseBody, { cast: false }); lab.position.set(0, 0.041, hy + 0.0006);
  // lid: origin on the hinge, extends toward -y (three +z)
  const l = new Builder(); l.box(red, [hx * 2, hy * 2, 0.012], [0, -hy, 0.007], 0.004); l.box(red, [hx * 2 - 0.05, hy * 2 - 0.05, 0.006], [0, -hy, 0.014], 0.003); l.box(foam, [hx * 2 - 0.03, hy * 2 - 0.03, 0.003], [0, -hy, 0.0005]);
  for (const s of [-1, 1]) l.box(steel, [0.02, 0.004, 0.010], [s * 0.066, -hy * 2 - 0.002, 0.007], 0.0015);
  l.build(lidBody);
  const mk = (tex, y, flip) => { const m = mesh(new THREE.PlaneGeometry(0.105, 0.105), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 }), lidBody, { cast: false }); m.position.set(0, y, hy); m.rotation.x = flip ? Math.PI / 2 : -Math.PI / 2; if (flip) m.rotation.z = 0; };
  mk(T.trefoilDecal("#e8620c"), 0.0173, false); mk(T.trefoilDecal("#e8620c"), -0.0012, true);
}

export function buildButton(base, cap) {
  const b = new Builder(), yellow = std({ color: 0xe6ac08, roughness: 0.4, clearcoat: 0.3 }), dark = std({ color: 0x17181a, roughness: 0.6 });
  b.add(yellow, lathe([[0.0001, 0], [0.036, 0], [0.036, 0.012], [0.034, 0.015], [0.022, 0.016], [0.0001, 0.016]])); b.add(dark, new THREE.TorusGeometry(0.0225, 0.0018, 10, 40).rotateX(Math.PI / 2), [0, 0, 0.0165]); b.build(base);
  const ring = mesh(new THREE.RingGeometry(0.0235, 0.0335, 48), new THREE.MeshStandardMaterial({ map: T.canvasTexture(512, 512, (g) => { g.fillStyle = "#e6ac08"; g.fillRect(0, 0, 512, 512); g.fillStyle = "#111"; g.font = "bold 66px Arial"; g.textAlign = "center"; const s = "SEAL  CASE  ·  SEAL  CASE  ·  "; for (let i = 0; i < s.length; i++) { g.save(); g.translate(256, 256); g.rotate((i / s.length) * Math.PI * 2); g.fillText(s[i], 0, -196); g.restore(); } }), roughness: 0.5 }), base, { cast: false }); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.0163;
  const red = std({ color: 0xb00a08, roughness: 0.28, clearcoat: 0.6, emissive: 0xff1a10, emissiveIntensity: 0.1 });
  mesh(lathe([[0.0001, -0.014], [0.013, -0.014], [0.015, -0.003], [0.0245, -0.002], [0.026, 0.001], [0.0258, 0.005], [0.022, 0.0098], [0.013, 0.0122], [0.0001, 0.0125]]), red, cap);
  return red;
}

export function buildAirlock(body) {
  const b = new Builder(), steel = std({ color: 0xb9bec3, metalness: 1, roughness: 0.32 }), mat = std({ color: 0x1d6f78, roughness: 0.85 }), led = new THREE.MeshStandardMaterial({ color: 0x0b2a18, emissive: 0x35ff8a, emissiveIntensity: 1.6 });
  b.box(steel, [0.22, 0.20, 0.004], [0, 0, 0.002]); b.box(mat, [0.206, 0.186, 0.007], [0, 0, 0.0065], 0.0015);
  for (const s of [-1, 1]) { b.box(steel, [0.222, 0.006, 0.019], [0, s * 0.098, 0.0095], 0.0015); b.box(steel, [0.006, 0.2, 0.019], [s * 0.108, 0, 0.0095], 0.0015); b.box(led, [0.17, 0.0012, 0.003], [0, s * 0.1014, 0.013]); }
  const rib = new THREE.CylinderGeometry(0.0009, 0.0009, 0.196, 6).rotateZ(Math.PI / 2); for (let k = -10; k <= 10; k++) b.add(mat, rib, [0, k * 0.0085, 0.0101]);
  b.build(body);
  const d = mesh(new THREE.PlaneGeometry(0.075, 0.016), new THREE.MeshStandardMaterial({ map: T.textDecal("AIRLOCK", { w: 512, h: 110, bg: "#e6ac08", fg: "#111", size: 84 }), roughness: 0.6 }), body, { cast: false }); d.rotation.x = -Math.PI / 2; d.position.set(0, 0.0004, 0.114);
  return led;
}

export function buildProps(B) {
  // pipette tip box, open rack of 96 filter tips under a clear hinged lid
  { const g = B.tipbox, b = new Builder(), blue = std({ color: 0x1b5fae, roughness: 0.45 }), rack = std({ color: 0xe8eaec, roughness: 0.5 });
    b.box(blue, [0.122, 0.086, 0.034], [0, 0, -0.013], 0.004); b.box(rack, [0.116, 0.080, 0.003], [0, 0, 0.005], 0.001); b.build(g);
    const tips = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0034, 0.0026, 0.014, 14, 1), std({ color: 0xf6efc9, roughness: 0.35, transparent: false }), 96), M = new THREE.Matrix4(); for (let k = 0; k < 96; k++) tips.setMatrixAt(k, M.makeTranslation(-0.0495 + (k % 12) * 0.009, 0.0135, -0.0315 + Math.floor(k / 12) * 0.009)); tips.castShadow = true; g.add(tips);
    mesh(new RoundedBoxGeometry(0.121, 0.026, 0.085, 2, 0.004), clear({ color: 0xcfe2f5, opacity: 0.2 }), g, { cast: false, order: 3 }).position.y = 0.017; }
  // disinfectant wipes tub
  { const g = B.wipes; mesh(lathe([[0.0001, -0.07], [0.043, -0.07], [0.0455, -0.067], [0.0455, 0.047], [0.0435, 0.049]]), std({ color: 0xf2f3f3, roughness: 0.4 }), g);
    mesh(new THREE.CylinderGeometry(0.0458, 0.0458, 0.1, 48, 1, true), std({ map: T.wipesLabel(), roughness: 0.35 }), g).position.y = -0.011; g.children.at(-1).rotation.y = -Math.PI / 2;
    mesh(lathe([[0.0465, 0.046], [0.0465, 0.060], [0.044, 0.064], [0.018, 0.066], [0.016, 0.070], [0.0001, 0.070]]), std({ color: 0x0a6ea8, roughness: 0.4 }), g); const w = mesh(new THREE.ConeGeometry(0.012, 0.032, 7, 1, true), std({ color: 0xffffff, roughness: 0.95, side: THREE.DoubleSide }), g); w.position.y = 0.08; w.rotation.set(0.25, 0, 0.3); }
  // petri dishes with agar and colonies
  for (const [k, n] of ["petri0", "petri1"].entries()) { const g = B[n];
    mesh(lathe([[0.0001, -0.0075], [0.043, -0.0075], [0.043, 0.005]]), clear(), g, { cast: false, order: 3 }); mesh(lathe([[0.0448, -0.003], [0.0448, 0.0073], [0.0001, 0.0075]]), clear(), g, { order: 4 });
    const agar = T.canvasTexture(256, 256, (c) => { c.fillStyle = k ? "#b5653a" : "#c9a45c"; c.fillRect(0, 0, 256, 256); for (let q = 0; q < 46; q++) { c.fillStyle = k ? "#f3ead0" : "#f6f2e2"; c.beginPath(); const a = q * 2.4, r = 14 * Math.sqrt(q); c.arc(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 2 + (q * 7) % 5, 0, 7); c.fill(); } });
    mesh(new THREE.CylinderGeometry(0.0422, 0.0422, 0.005, 40), std({ map: agar, roughness: 0.2 }), g).position.y = -0.0042; }
  mediaBottle(B.bottle, 0xd23a4d, "DMEM", "high glucose, phenol red");
  { const g = new THREE.Group(); g.rotation.y = 0.4; B.marker.add(g); const p = new THREE.Group(); p.rotation.z = Math.PI / 2; g.add(p);
    mesh(lathe([[0.0001, -0.064], [0.005, -0.064], [0.0063, -0.061], [0.0063, 0.022]], 24), std({ color: 0xf0f0ee, roughness: 0.4 }), p); mesh(lathe([[0.0066, 0.02], [0.0066, 0.056], [0.004, 0.063], [0.0001, 0.064]], 24), std({ color: 0x14161a, roughness: 0.45 }), p); }
}

/** GL45 media bottle, 132 mm tall, origin at mid height. */
export function mediaBottle(g, color, title, sub, level = 0.6) {
  const H = 0.066; mesh(lathe([[0.0001, -H], [0.031, -H], [0.034, -H + 0.004], [0.034, 0.022], [0.030, 0.034], [0.0165, 0.042], [0.0165, 0.05]]), clear({ opacity: 0.26, roughness: 0.04 }), g, { cast: false, order: 3 });
  const top = -H + (0.022 + H) * level; mesh(lathe([[0.0001, -H + 0.003], [0.0295, -H + 0.003], [0.0325, -H + 0.006], [0.0325, top], [0.0001, top]]), std({ color, roughness: 0.1, transparent: true, opacity: 0.9 }), g, { order: 2 }).castShadow = true;
  mesh(new THREE.CylinderGeometry(0.0344, 0.0344, 0.038, 40, 1, true, -1.1, 2.2), std({ map: T.bottleLabel(title, sub), roughness: 0.6, side: THREE.DoubleSide }), g).position.y = -0.018;
  mesh(new THREE.CylinderGeometry(0.0205, 0.0205, 0.022, 40), std({ color: 0x1766b8, roughness: 0.45 }), g).position.y = 0.055;
}

/** Angle-weighted normals with a crease limit: decimated CAD surfaces shade smoothly while machined edges stay crisp. */
export function creaseNormals(geometry, limit = 0.9) {
  const p = geometry.attributes.position.array, n = p.length / 9, fn = new Float32Array(n * 3), out = new Float32Array(p.length), map = new Map(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), cos = Math.cos(limit), w = new Float32Array(n * 3);
  const key = (i) => `${Math.round(p[i] * 2e4)},${Math.round(p[i + 1] * 2e4)},${Math.round(p[i + 2] * 2e4)}`;
  for (let f = 0; f < n; f++) {
    A.fromArray(p, f * 9); B.fromArray(p, f * 9 + 3); C.fromArray(p, f * 9 + 6); e1.subVectors(B, A).cross(e2.subVectors(C, A)).normalize().toArray(fn, f * 3); const v = [A, B, C];
    for (let k = 0; k < 3; k++) { w[f * 3 + k] = e1.subVectors(v[(k + 1) % 3], v[k]).angleTo(e2.subVectors(v[(k + 2) % 3], v[k])) || 0; const q = key(f * 9 + k * 3); let l = map.get(q); if (!l) map.set(q, (l = [])); l.push(f * 3 + k); }
  }
  for (const l of map.values()) for (const c of l) { const f = (c / 3) | 0; let x = 0, y = 0, z = 0; for (const d of l) { const h = (d / 3) | 0; if (fn[f * 3] * fn[h * 3] + fn[f * 3 + 1] * fn[h * 3 + 1] + fn[f * 3 + 2] * fn[h * 3 + 2] >= cos) { x += fn[h * 3] * w[d]; y += fn[h * 3 + 1] * w[d]; z += fn[h * 3 + 2] * w[d]; } } const s = Math.hypot(x, y, z) || 1; out[c * 3] = x / s; out[c * 3 + 1] = y / s; out[c * 3 + 2] = z / s; }
  geometry.setAttribute("normal", new THREE.BufferAttribute(out, 3));
}
