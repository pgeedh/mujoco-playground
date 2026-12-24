// The BSL-4 suite around the bench: walls, floor, ceiling, biosafety cabinet, pass-through, counter, instruments.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as T from "./textures.js";
import { Builder, V, std, mediaBottle } from "./labware.js";

export const ROOM = { x: 2.7, y0: -2.7, y1: 1.75, h: 2.75 };
export const PANELS = [[-1.0, -0.75], [1.0, -0.75], [-1.0, 0.75], [1.0, 0.75]];    // ceiling luminaires (x, y)

export function sharedMaterials() {
  const br = T.brushed([2, 2]);
  return {
    steel: std({ color: 0xa3a9ad, metalness: 0.95, roughness: 0.74, roughnessMap: br, bumpMap: br, bumpScale: 0.15 }),
    steelDark: std({ color: 0xa9aeb2, metalness: 0.9, roughness: 0.45 }), chrome: std({ color: 0xd6dadd, metalness: 1, roughness: 0.12 }),
    wall: std({ color: 0xdfe4e5, roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.35 }), seam: std({ color: 0x9aa3a6, roughness: 0.8 }),
    enamel: std({ color: 0xe8ebec, roughness: 0.32, clearcoat: 0.4 }), grey: std({ color: 0x8b9499, roughness: 0.5 }), dark: std({ color: 0x16181b, roughness: 0.5 }), rubber: std({ color: 0x101113, roughness: 0.85 }),
    blue: std({ color: 0x2465a5, roughness: 0.4 }), yellow: std({ color: 0xe0a80c, roughness: 0.45 }), top: std({ color: 0x23272b, roughness: 0.38, clearcoat: 0.2 }),
    glass: std({ color: 0xd4e6ea, roughness: 0.03, transparent: true, opacity: 0.16, depthWrite: false, envMapIntensity: 1.6, side: THREE.DoubleSide }),
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 3.55, 3.7) }), cabLamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.9, 3.0) }),
    perf: std({ map: T.perforated([26, 14]), color: 0xeef1f2, roughness: 0.5 }), ledG: new THREE.MeshStandardMaterial({ color: 0x041a0c, emissive: 0x2dff7e, emissiveIntensity: 2.2 }), ledR: new THREE.MeshStandardMaterial({ color: 0x1c0303, emissive: 0xff2a18, emissiveIntensity: 2.4 }),
  };
}

export function buildRoom(root, M, screens) {
  const { x: X, y0, y1, h: H } = ROOM, b = new Builder(), flat = new Builder();
  const plane = (w, h, mat, pos, rot, order = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.copy(V(...pos)); m.rotation.set(...rot); m.receiveShadow = true; m.renderOrder = order; root.add(m); return m; };

  // --- walls: 0.9 m composite panels with flush sealed joints; single sided so an orbiting camera sees in ---
  const wall = (len, at, rotY) => {
    const n = Math.round(len / 0.9), w = len / n, g = new THREE.Group(); g.position.copy(V(...at)); g.rotation.y = rotY; root.add(g);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(len, H), M.seam); back.position.set(0, H / 2, -0.004); g.add(back);
    for (let i = 0; i < n; i++) for (const [z0, z1] of [[0.1, 1.35], [1.35, H]]) { const s = new THREE.Shape(), a = w / 2 - 0.003, c = (z1 - z0) / 2 - 0.003, r = 0.004; s.moveTo(-a + r, -c); s.lineTo(a - r, -c); s.quadraticCurveTo(a, -c, a, -c + r); s.lineTo(a, c - r); s.quadraticCurveTo(a, c, a - r, c); s.lineTo(-a + r, c); s.quadraticCurveTo(-a, c, -a, c - r); s.lineTo(-a, -c + r); s.quadraticCurveTo(-a, -c, -a + r, -c);
      const p = new THREE.Mesh(new THREE.ShapeGeometry(s, 3), M.wall); p.position.set(-len / 2 + (i + 0.5) * w, (z0 + z1) / 2, 0); p.receiveShadow = true; g.add(p); }
    // coved epoxy skirting: the floor runs up the wall on a 60 mm radius
    const pts = []; for (let k = 0; k <= 10; k++) { const a = (k / 10) * Math.PI / 2; pts.push([0.06 - 0.06 * Math.sin(a), 0.06 - 0.06 * Math.cos(a)]); }
    const prof = [...pts.map(([d, z]) => [d, z]), [0, 0.115]], vs = [], idx = []; prof.forEach(([d, z]) => { vs.push(-len / 2, z + 0.0005, d + 0.001, len / 2, z + 0.0005, d + 0.001); }); for (let k = 0; k < prof.length - 1; k++) idx.push(2 * k, 2 * k + 1, 2 * k + 2, 2 * k + 1, 2 * k + 3, 2 * k + 2);
    const cg = new THREE.BufferGeometry(); cg.setAttribute("position", new THREE.Float32BufferAttribute(vs, 3)); cg.setIndex(idx); cg.computeVertexNormals(); const cm = new THREE.Mesh(cg, M.cove); cm.receiveShadow = true; g.add(cm);
  };
  M.cove = std({ color: 0x8f9c9f, roughness: 0.35, side: THREE.DoubleSide });
  wall(2 * X, [0, y1, 0], 0); wall(y1 - y0, [-X, (y0 + y1) / 2, 0], Math.PI / 2); wall(y1 - y0, [X, (y0 + y1) / 2, 0], -Math.PI / 2); wall(2 * X, [0, y0, 0], Math.PI);

  // --- ceiling: HEPA terminal modules and sealed luminaires in a white grid ---
  plane(2 * X, y1 - y0, M.enamel, [0, (y0 + y1) / 2, H], [Math.PI / 2, 0, 0]);
  for (const [x, y] of PANELS) { flat.box(M.lamp, [1.15, 0.27, 0.01], [x, y, H - 0.012]); for (const s of [-1, 1]) { flat.box(M.enamel, [1.21, 0.03, 0.03], [x, y + s * 0.15, H - 0.012], 0.003); flat.box(M.enamel, [0.03, 0.33, 0.03], [x + s * 0.59, y, H - 0.012], 0.003); } }
  for (const [x, y] of [[0, 0], [-2.05, 0], [2.05, 0], [0, -1.5], [0, 1.15]]) { flat.box(M.perf, [0.6, 0.6, 0.02], [x, y, H - 0.012]); for (const s of [-1, 1]) { flat.box(M.steelDark, [0.64, 0.02, 0.03], [x, y + s * 0.31, H - 0.012]); flat.box(M.steelDark, [0.02, 0.64, 0.03], [x + s * 0.31, y, H - 0.012]); } }

  // --- floor marking: one tape loop round the robot cell ---
  const loop = (x, y, w, t) => { for (const s of [-1, 1]) { const a = plane(w * 2 + t, t, M.tape(w * 2 / t), [x, y + s * 0.88, 0.0012], [-Math.PI / 2, 0, 0], 1), c = plane(1.76 - t, t, M.tape(1.76 / t), [x + s * w, y, 0.0012], [-Math.PI / 2, 0, Math.PI / 2], 1); for (const m of [a, c]) { m.material.polygonOffset = true; m.material.polygonOffsetFactor = -2; m.material.polygonOffsetUnits = -2; } } };
  M.tape = (n) => new THREE.MeshStandardMaterial({ map: T.hazardTape(n), roughness: 0.55 }); loop(0, 0, 1.3, 0.075);

  // --- main bench: welded stainless frame, marine-edge top, lower shelf ---
  b.box(M.steel, [1.9, 1.0, 0.036], [0, 0, 0.382], 0.006);
  for (const s of [-1, 1]) { b.box(M.steel, [0.013, 1.0, 0.012], [s * 0.944, 0, 0.402], 0.004); }
  b.box(M.steel, [1.9, 0.013, 0.012], [0, 0.494, 0.402], 0.004);
  for (const x of [-0.88, 0.88]) for (const y of [-0.43, 0.43]) { b.box(M.steelDark, [0.045, 0.045, 0.33], [x, y, 0.2], 0.004); b.cyl(M.rubber, 0.028, 0.012, [x, y, 0.006]); b.cyl(M.chrome, 0.01, 0.04, [x, y, 0.03]); }
  b.box(M.steel, [1.74, 0.84, 0.014], [0, 0, 0.125], 0.004); for (const y of [-0.43, 0.43]) b.box(M.steelDark, [1.72, 0.035, 0.035], [0, y, 0.335], 0.003);
  // robot controllers on the shelf, cables to each base
  for (const x of [-0.38, 0.38]) { b.box(M.dark, [0.42, 0.40, 0.13], [x, -0.12, 0.2], 0.008); b.box(M.grey, [0.4, 0.006, 0.11], [x, -0.322, 0.2], 0.002); for (let k = 0; k < 9; k++) b.box(M.dark, [0.13, 0.004, 0.004], [x - 0.1, -0.3265, 0.16 + k * 0.01]); b.cyl(M.ledG, 0.004, 0.004, [x + 0.16, -0.327, 0.235], [Math.PI / 2, 0, 0], 12);
    b.box(M.chrome, [0.23, 0.23, 0.008], [x, -0.42, 0.4015], 0.003);
    const c = new THREE.CatmullRomCurve3([V(x + 0.06, -0.5, 0.43), V(x + 0.07, -0.545, 0.42), V(x + 0.08, -0.55, 0.33), V(x + 0.11, -0.48, 0.25), V(x + 0.12, -0.34, 0.21)]); b.add(M.rubber, new THREE.TubeGeometry(c, 40, 0.007, 10)); }

  // --- back counter with instruments ---
  const cy = 1.44; b.box(M.top, [2.86, 0.62, 0.035], [0.9, cy, 0.86], 0.005); b.box(M.top, [2.86, 0.02, 0.1], [0.9, y1 - 0.012, 0.925], 0.003);
  for (let k = 0; k < 4; k++) { const x = -0.17 + k * 0.715; b.box(M.enamel, [0.705, 0.55, 0.72], [x, cy + 0.02, 0.475], 0.004);
    if (k % 2) for (const z of [0.72, 0.5, 0.25]) { b.box(M.enamel, [0.68, 0.02, z === 0.72 ? 0.16 : 0.225], [x, cy - 0.262, z - 0.01], 0.004); b.box(M.chrome, [0.2, 0.016, 0.012], [x, cy - 0.283, z + 0.045], 0.004); }
    else for (const s of [-1, 1]) { b.box(M.enamel, [0.337, 0.02, 0.67], [x + s * 0.171, cy - 0.262, 0.475], 0.004); b.box(M.chrome, [0.012, 0.016, 0.16], [x + s * 0.035, cy - 0.283, 0.68], 0.004); } }
  b.box(M.dark, [2.8, 0.48, 0.11], [0.9, cy + 0.04, 0.055]);
  // refrigerated centrifuge
  { const x = 1.62, y = 1.40, z = 0.8775; b.box(M.enamel, [0.46, 0.44, 0.23], [x, y, z + 0.125], 0.02); b.cyl(M.grey, 0.185, 0.03, [x, y + 0.02, z + 0.25], null, 64, 0.17); b.cyl(M.glass, 0.06, 0.006, [x, y + 0.02, z + 0.268]); b.box(M.dark, [0.42, 0.012, 0.075], [x, y - 0.221, z + 0.17], 0.004, [0, 0, 0]); for (const s of [-1, 1]) b.cyl(M.rubber, 0.02, 0.012, [x + s * 0.18, y - 0.16, z + 0.006]); b.box(M.chrome, [0.12, 0.02, 0.012], [x, y - 0.2, z + 0.262], 0.004); }
  // incubator / CO2 with glass door at the right end, stacked shaker
  { const x = 2.12, y = 1.42, z = 0.8775; b.box(M.enamel, [0.42, 0.5, 0.52], [x, y, z + 0.265], 0.014); b.box(M.dark, [0.33, 0.012, 0.34], [x, y - 0.251, z + 0.225], 0.01); b.box(M.chrome, [0.014, 0.03, 0.24], [x - 0.185, y - 0.27, z + 0.225], 0.005); }
  // pipette carousel
  { const x = 0.98, y = 1.38, z = 0.8775; b.cyl(M.grey, 0.085, 0.018, [x, y, z + 0.009], null, 48); b.cyl(M.chrome, 0.009, 0.30, [x, y, z + 0.16]); b.cyl(M.grey, 0.07, 0.014, [x, y, z + 0.265], null, 48); b.add(M.grey, new THREE.SphereGeometry(0.016, 20, 12), [x, y, z + 0.315]);
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + 0.3, px = x + Math.cos(a) * 0.082, py = y + Math.sin(a) * 0.082, col = [M.blue, M.yellow, M.grey][k % 3]; b.cyl(M.enamel, 0.011, 0.11, [px, py, z + 0.225], null, 20, 0.0135); b.cyl(M.enamel, 0.004, 0.09, [px, py, z + 0.125], null, 16, 0.007); b.cyl(col, 0.0075, 0.018, [px, py, z + 0.292], null, 20); } }
  // two monitors on arms, screens are live
  for (const [x, w, s, tilt] of [[0.33, 0.56, screens.main, 0.0], [-0.24, 0.36, screens.side, 0.28]]) { const z = 1.155, y = 1.52; b.box(M.dark, [w, 0.028, w * 0.6], [x, y, z], 0.006, [0, tilt, 0]); b.box(M.dark, [0.05, 0.05, 0.2], [x, y + 0.04, 0.98], 0.006); b.box(M.dark, [0.22, 0.17, 0.012], [x, y + 0.02, 0.884], 0.004);
    const m = plane(w - 0.02, w * 0.6 - 0.02, new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: s.tex, emissiveIntensity: 1.15, roughness: 0.18 }), [x + Math.sin(tilt) * -0.0, y - 0.0148, z], [0, tilt, 0]); if (tilt) { m.position.x += Math.sin(tilt) * 0.0148; m.position.z += (Math.cos(tilt) - 1) * 0.0148; } }
  b.box(M.dark, [0.36, 0.13, 0.014], [0.3, 1.26, 0.885], 0.005); { const k = new Builder(); for (let r = 0; r < 5; r++) for (let c = 0; c < 15; c++) k.box(M.grey, [0.019, 0.018, 0.006], [0.3 - 0.161 + c * 0.023, 1.212 + r * 0.023, 0.894], 0.002); k.build(root, { cast: false }); }

  // --- class II biosafety cabinet on the left ---
  { const x = -1.62, W = 1.36, y = 1.28, yf = y - 0.40; b.box(M.enamel, [W, 0.8, 0.62], [x, y, 2.0], 0.012); b.box(M.enamel, [0.07, 0.8, 0.86], [x - W / 2 + 0.035, y, 1.27], 0.008); b.box(M.enamel, [0.07, 0.8, 0.86], [x + W / 2 - 0.035, y, 1.27], 0.008); b.box(M.steel, [W - 0.12, 0.02, 0.86], [x, y + 0.37, 1.27]);
    b.box(M.steel, [W, 0.80, 0.05], [x, y, 0.83], 0.008); b.box(M.enamel, [W, 0.06, 0.09], [x, yf + 0.02, 0.83], 0.012); for (let k = 0; k < 40; k++) b.box(M.dark, [0.016, 0.05, 0.002], [x - 0.585 + k * 0.03, yf + 0.085, 0.856]);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) b.box(M.steelDark, [0.05, 0.05, 0.8], [x + sx * (W / 2 - 0.05), y + sy * 0.33, 0.4], 0.004); b.box(M.steelDark, [W - 0.1, 0.04, 0.04], [x, y + 0.33, 0.2], 0.003);
    flat.box(M.cabLamp, [W - 0.3, 0.06, 0.012], [x, yf + 0.12, 1.682]); flat.box(M.glass, [W - 0.14, 0.006, 0.52], [x, yf + 0.028, 1.44]); b.box(M.chrome, [W - 0.14, 0.022, 0.018], [x, yf + 0.026, 1.175], 0.004);
    b.box(M.dark, [0.34, 0.012, 0.12], [x + 0.36, yf - 0.002, 1.88], 0.006); plane(0.31, 0.095, new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffffff, emissiveMap: screens.bsc.tex, emissiveIntensity: 1.1, roughness: 0.3 }), [x + 0.36, yf - 0.0095, 1.88], [0, 0, 0]);
    plane(0.15, 0.15, new THREE.MeshStandardMaterial({ map: T.trefoilDecal("#e8620c"), roughness: 0.5 }), [x - 0.42, yf - 0.0015, 1.90], [0, 0, 0]);
    const g = new THREE.PointLight(0xe4f4ff, 1.3, 2.2, 1.6); g.position.copy(V(x, y - 0.34, 1.62)); root.add(g);
    for (const [k, c, t, s] of [[0, 0xd23a4d, "DMEM", "phenol red"], [1, 0xe7c25a, "FBS", "heat inactivated"], [2, 0xcfe6ee, "PBS 1x", "pH 7.4"]]) { const q = new THREE.Group(); q.position.copy(V(x - 0.4 + k * 0.1, y + 0.18, 0.855 + 0.066)); root.add(q); mediaBottle(q, c, t, s, 0.5 + 0.2 * k); }
    b.box(M.yellow, [0.16, 0.12, 0.14], [x + 0.42, y + 0.18, 0.927], 0.008); b.box(M.grey, [0.166, 0.126, 0.02], [x + 0.42, y + 0.18, 1.005], 0.006); }

  // --- double-door pass-through in the back wall (right) with interlock lamps; dim corridor behind the glass ---
  { const x = 1.2, z = 1.72, y = y1; b.box(M.steel, [0.92, 0.05, 0.62], [x, y - 0.02, z], 0.01); b.box(M.steelDark, [0.8, 0.03, 0.5], [x, y - 0.045, z], 0.02); b.box(M.rubber, [0.62, 0.01, 0.34], [x, y - 0.062, z], 0.02); plane(0.58, 0.30, new THREE.MeshPhysicalMaterial({ color: 0x0c1418, roughness: 0.04, metalness: 0.2, emissive: 0x16323a, emissiveIntensity: 0.9 }), [x, y - 0.068, z], [0, 0, 0]);
    for (const s of [-1, 1]) { b.cyl(M.chrome, 0.012, 0.08, [x - 0.41, y - 0.06, z + s * 0.17], null, 20); } b.box(M.chrome, [0.02, 0.03, 0.2], [x + 0.36, y - 0.085, z], 0.006); b.box(M.dark, [0.08, 0.02, 0.14], [x + 0.54, y - 0.012, z], 0.005); b.cyl(M.ledR, 0.009, 0.006, [x + 0.54, y - 0.024, z + 0.04], [Math.PI / 2, 0, 0], 16); }

  // --- airtight personnel door on the right wall with a round port ---
  { const x = X, y = -0.55, r = [0, -Math.PI / 2, 0]; b.box(M.steel, [0.05, 1.12, 2.14], [x - 0.02, y, 1.09], 0.02); b.box(M.enamel, [0.07, 0.94, 1.96], [x - 0.035, y, 1.07], 0.03); b.add(M.chrome, new THREE.TorusGeometry(0.17, 0.02, 16, 64).rotateY(Math.PI / 2), [x - 0.075, y, 1.55]); const p = new THREE.Mesh(new THREE.CircleGeometry(0.165, 48), std({ color: 0x0b1418, roughness: 0.03, emissive: 0x14333c, emissiveIntensity: 0.8 })); p.position.copy(V(x - 0.074, y, 1.55)); p.rotation.set(...r); root.add(p);
    for (const [dz, dy] of [[1.7, -0.42], [1.7, 0.42], [0.45, -0.42], [0.45, 0.42]]) b.box(M.chrome, [0.05, 0.05, 0.14], [x - 0.085, y + dy, dz], 0.01); b.add(M.chrome, new THREE.TorusGeometry(0.11, 0.011, 12, 48).rotateY(Math.PI / 2), [x - 0.13, y, 1.02]); for (let k = 0; k < 3; k++) b.cyl(M.chrome, 0.008, 0.21, [x - 0.13, y, 1.02], [k * Math.PI / 3, 0, 0], 12); b.cyl(M.chrome, 0.014, 0.09, [x - 0.1, y, 1.02], [0, 0, Math.PI / 2], 16);
    plane(0.33, 0.44, new THREE.MeshStandardMaterial({ map: M.signTex, roughness: 0.45 }), [x - 0.002, y + 0.9, 1.5], r); }
  // the same sign where the operator sees it, on the splash wall between monitors and centrifuge
  plane(0.255, 0.34, new THREE.MeshStandardMaterial({ map: M.signTex, roughness: 0.45 }), [0.83, y1 - 0.003, 1.21], [0, 0, 0]);

  // --- coiled breathing-air hoses and their ceiling manifold ---
  for (const [x, y] of [[-2.2, -0.35], [2.25, 0.55]]) { const pts = [], n = 260; for (let k = 0; k <= n; k++) { const t = k / n, a = t * Math.PI * 2 * 15, r = 0.075 * Math.min(1, 9 * t, 9 * (1 - t)); pts.push(V(x + Math.cos(a) * r, y + Math.sin(a) * r, H - 0.12 - t * 0.95 - 0.12 * t * t)); } b.add(M.yellow, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 1100, 0.0085, 8)); b.cyl(M.chrome, 0.016, 0.12, [x, y, H - 0.07], null, 20); b.cyl(M.chrome, 0.013, 0.07, [x, y, H - 1.22], null, 20); }
  b.cyl(M.steelDark, 0.025, 4.6, [0, 1.62, H - 0.1], [0, 0, Math.PI / 2], 20); b.cyl(M.steelDark, 0.018, 4.6, [0, 1.68, H - 0.2], [0, 0, Math.PI / 2], 20);
  b.build(root); flat.build(root, { cast: false });
}

/** CC0 scanned props (Poly Haven). Failure to load any of them never blocks the mission. */
export async function loadProps(root, base) {
  const L = new GLTFLoader(), get = (n) => L.loadAsync(`${base}${n}/${n}.gltf`).then((g) => g.scene).catch((e) => (console.warn("lab prop missing:", n, e.message), null));
  const [mic, chem, cam, ext] = await Promise.all(["industrial_microscope", "chemistry_set", "security_camera_01", "korean_fire_extinguisher_01"].map(get));
  const put = (o, pos, yaw, s = 1) => { o.position.copy(V(...pos)); o.rotation.y = yaw; o.scale.setScalar(s); o.traverse((m) => { if (m.isMesh) { m.castShadow = !m.material.transparent; m.receiveShadow = true; } }); root.add(o); };
  if (mic) put(mic, [-0.40, 1.27, 0.8775], 0.5 + Math.PI, 0.92);
  if (cam) put(cam, [-2.45, 1.55, 2.3], 0.8, 0.8);
  if (ext) put(ext, [2.45, -1.5, 0], -Math.PI / 2, 0.9);
  if (chem) { const glass = std({ color: 0xe6f0f2, transparent: true, opacity: 0.24, roughness: 0.04, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.5 });
    chem.traverse((o) => { if (o.isMesh && /beaker/.test(o.name + (o.parent ? o.parent.name : ""))) o.material = glass; });
    const n = (s) => chem.getObjectByName("chemistry_set_" + s), z = 0.8775; let k = 0;
    const place = (names, x, y) => { const g = new THREE.Group(); for (const q of names) { const o = n(q); if (o) { o.position.set(0, 0, 0); g.add(o); } } put(g, [x, y, z], k++ * 1.3); };
    place(["bottle_dark_c", "bottle_dark_c_lid"], 1.20, 1.52); place(["bottle_dark_d", "bottle_dark_d_cork"], 1.26, 1.45); place(["bottle_dark_a", "bottle_dark_a_lid"], 1.19, 1.39); place(["bottle_clear_c", "bottle_clear_c_lid"], 1.30, 1.56); place(["beaker_med"], 0.72, 1.33); place(["beaker_large"], 0.80, 1.55); place(["beaker_small"], 0.79, 1.27); }
}
