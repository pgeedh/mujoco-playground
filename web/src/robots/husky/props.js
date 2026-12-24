// Modelled hardware: lander AURORA-1 (Phoenix / InSight style), the rover's science kit, survey beacons and the spotted rock.
// Local axes are MuJoCo's (x forward, y left, z up): build with z up, then the group is rotated to three.js once.
import * as THREE from "three";
import { atmo, dusty } from "./atmosphere.js";

const zUp = () => { const g = new THREE.Group(), i = new THREE.Group(); i.rotation.x = -Math.PI / 2; g.add(i); return [g, i]; };
const canvasTex = (w, h, draw, srgb = true) => { const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h); const t = new THREE.CanvasTexture(c); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
const std = (o) => new THREE.MeshStandardMaterial(o);
function add(parent, geo, mat, pos = [0, 0, 0], rot = [0, 0, 0]) { const m = new THREE.Mesh(geo, mat); m.position.set(...pos); m.rotation.set(...rot); m.castShadow = m.receiveShadow = true; parent.add(m); return m; }
const cylZ = (r0, r1, h, n = 24) => new THREE.CylinderGeometry(r1, r0, h, n).rotateX(Math.PI / 2);                 // along z, r0 at the bottom
function strut(parent, a, b, r, mat) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), m = add(parent, new THREE.CylinderGeometry(r, r, d.length(), 12), mat); m.position.copy(A).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return m; }

const cells = (g, w, h, nx, ny) => { g.fillStyle = "#b9b4aa"; g.fillRect(0, 0, w, h); for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const v = 0.85 + 0.3 * Math.random(); g.fillStyle = `rgb(${20 * v},${24 * v},${46 * v})`; g.fillRect((i * w) / nx + 1.5, (j * h) / ny + 1.5, w / nx - 3, h / ny - 3); g.fillStyle = "rgba(170,175,190,.35)"; for (let k = 1; k < 4; k++) g.fillRect((i * w) / nx + (k * w) / nx / 4, (j * h) / ny + 1.5, 0.8, h / ny - 3); } };
function foilNormal() { return canvasTex(512, 512, (g, w, h) => { const im = g.createImageData(w, h), pts = [...Array(420)].map(() => [Math.random() * w, Math.random() * h, Math.random() * 2 - 1, Math.random() * 2 - 1]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let b = 1e9, q = pts[0]; for (const p of pts) { let dx = Math.abs(x - p[0]), dy = Math.abs(y - p[1]); dx = Math.min(dx, w - dx); dy = Math.min(dy, h - dy); const d = dx * dx + dy * dy; if (d < b) { b = d; q = p; } } const o = (y * w + x) * 4; im.data[o] = 128 + q[2] * 62; im.data[o + 1] = 128 + q[3] * 62; im.data[o + 2] = 225; im.data[o + 3] = 255; } g.putImageData(im, 0, 0); }, false); }

export function buildLander() {
  const [root, L] = zUp(), nm = foilNormal(); nm.wrapS = nm.wrapT = THREE.RepeatWrapping; nm.repeat.set(3, 1);
  const foil = dusty(std({ color: 0xd9a441, metalness: 0.95, roughness: 0.32, normalMap: nm, normalScale: new THREE.Vector2(0.9, 0.9) }), 0.3), white = dusty(std({ color: 0xd8d6d0, roughness: 0.55 }), 0.4), alu = dusty(std({ color: 0xb9bcc0, metalness: 0.85, roughness: 0.38 }), 0.3), dark = dusty(std({ color: 0x24262a, roughness: 0.6, metalness: 0.3 }), 0.35), black = dusty(std({ color: 0x0a0b0d, roughness: 0.18, metalness: 0.2 }), 0.08);
  const hex = (r, h, bev) => { const s = new THREE.Shape(); for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.2832 + 0.5236; s[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: h, bevelSize: bev, bevelThickness: bev, bevelSegments: 2 }); };
  add(L, hex(0.86, 0.3, 0.03), foil, [0, 0, 0.74]); add(L, hex(0.98, 0.035, 0.008), white, [0, 0, 1.08]);
  // propulsion: tanks under the deck and descent thrusters
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.2832; if (i % 2) add(L, new THREE.SphereGeometry(0.19, 28, 18), foil, [0.55 * Math.cos(a), 0.55 * Math.sin(a), 0.74]); for (const d of [-0.14, 0.14]) add(L, cylZ(0.055, 0.022, 0.12, 20), dark, [0.8 * Math.cos(a + d), 0.8 * Math.sin(a + d), 0.66]); }
  // legs
  for (const deg of [90, 210, 330]) { const a = deg / 57.2958, c = Math.cos(a), s = Math.sin(a), f = [1.35 * c, 1.35 * s, 0.1];
    strut(L, [0.8 * c, 0.8 * s, 1.02], f, 0.04, alu); strut(L, [0.8 * c, 0.8 * s, 1.02], [1.12 * c, 1.12 * s, 0.49], 0.055, white); for (const d of [-0.5, 0.5]) strut(L, [0.8 * Math.cos(a + d), 0.8 * Math.sin(a + d), 0.74], [1.24 * c, 1.24 * s, 0.28], 0.02, alu);
    add(L, cylZ(0.12, 0.17, 0.05, 28), alu, [f[0], f[1], 0.045]); add(L, new THREE.SphereGeometry(0.06, 16, 12), dark, f); }
  // fan solar arrays on both sides
  const ct = canvasTex(1024, 1024, (g, w, h) => { cells(g, w, h, 22, 22); g.strokeStyle = "#8d8a84"; g.lineWidth = 7; for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.2832; g.beginPath(); g.moveTo(w / 2, h / 2); g.lineTo(w / 2 + w * Math.cos(a), h / 2 + h * Math.sin(a)); g.stroke(); } });
  const pv = dusty(std({ map: ct, roughness: 0.42, metalness: 0 }), 0.24, "m");
  for (const sg of [-1, 1]) { const c = [0, sg * 2.12, 1.02], disc = new THREE.CircleGeometry(1.06, 10); add(L, disc, pv, [c[0], c[1], c[2] + 0.012]); add(L, cylZ(1.065, 1.065, 0.016, 10).rotateZ(Math.PI / 2), alu, c); add(L, cylZ(0.09, 0.09, 0.07), alu, c); strut(L, [0, sg * 0.75, 0.95], [0, sg * 2.1, 0.98], 0.03, alu);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.2832; strut(L, c, [c[0] + 1.05 * Math.cos(a), c[1] + 1.05 * Math.sin(a), c[2] - 0.02], 0.007, alu); } }
  // deck instruments
  const box = (x, y, w, d, h, m, r = 0) => add(L, new THREE.BoxGeometry(w, d, h), m, [x, y, 1.12 + h / 2], [0, 0, r]);
  box(0.42, 0.3, 0.32, 0.26, 0.2, white, 0.2); box(-0.38, 0.34, 0.3, 0.36, 0.14, foil, -0.3); box(-0.5, -0.12, 0.2, 0.26, 0.24, white); box(0.12, -0.55, 0.36, 0.16, 0.1, dark); box(0.62, -0.1, 0.12, 0.2, 0.12, alu); box(0.05, 0.02, 0.28, 0.24, 0.07, alu, 0.4);
  const label = canvasTex(512, 128, (g, w, h) => { g.fillStyle = "#e4e2dc"; g.fillRect(0, 0, w, h); g.fillStyle = "#1a1c22"; g.font = "700 74px Helvetica,Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("AURORA-1", w / 2, h / 2 + 4); }); add(L, new THREE.PlaneGeometry(0.5, 0.125), dusty(std({ map: label, roughness: 0.6 }), 0.25, "m"), [0.79, 0, 0.92], [Math.PI / 2, Math.PI / 2, 0]);
  // stereo camera mast, high-gain dish, UHF helix, wind mast, robotic arm
  strut(L, [0.3, -0.35, 1.1], [0.3, -0.35, 1.82], 0.022, alu); add(L, new THREE.BoxGeometry(0.1, 0.26, 0.09), white, [0.3, -0.35, 1.86]); for (const d of [-0.08, 0.08]) add(L, new THREE.CylinderGeometry(0.026, 0.026, 0.05, 18).rotateZ(Math.PI / 2), black, [0.37, -0.35 + d, 1.86]);
  strut(L, [-0.45, 0.02, 1.1], [-0.45, 0.02, 1.62], 0.025, alu); const dish = new THREE.Group(); dish.position.set(-0.45, 0.02, 1.72); dish.rotation.set(0.5, 0.75, 0); L.add(dish);
  const prof = [...Array(14)].map((_, i) => new THREE.Vector2((i / 13) * 0.3, 0.55 * ((i / 13) * 0.3) ** 2 * 2.2)); const dm = white.clone(); dusty(dm, 0.35); dm.side = THREE.DoubleSide; add(dish, new THREE.LatheGeometry(prof, 40).rotateX(Math.PI / 2), dm); for (let i = 0; i < 3; i++) { const a = i * 2.094; strut(dish, [0.27 * Math.cos(a), 0.27 * Math.sin(a), 0.09], [0, 0, 0.26], 0.005, alu); } add(dish, cylZ(0.03, 0.02, 0.05), dark, [0, 0, 0.26]);
  add(L, cylZ(0.05, 0.035, 0.3), white, [-0.1, 0.6, 1.27]); strut(L, [0.6, 0.38, 1.1], [0.6, 0.38, 2.15], 0.01, alu); for (let i = 0; i < 3; i++) strut(L, [0.6, 0.38, 2.1 - i * 0.3], [0.68, 0.38, 2.1 - i * 0.3], 0.006, dark);
  strut(L, [0.7, -0.45, 1.14], [1.0, -0.95, 1.62], 0.028, alu); strut(L, [1.0, -0.95, 1.62], [1.45, -1.25, 0.75], 0.022, alu); add(L, new THREE.SphereGeometry(0.05, 16, 12), dark, [1.0, -0.95, 1.62]); add(L, new THREE.BoxGeometry(0.1, 0.09, 0.09), dark, [1.45, -1.25, 0.7]);
  for (let i = 0; i < 7; i++) { const a = i * 0.9, p = [...Array(5)].map((_, k) => new THREE.Vector3(0.75 * Math.cos(a + k * 0.16) * (0.5 + 0.12 * k), 0.75 * Math.sin(a + k * 0.16) * (0.5 + 0.12 * k), 1.135 + 0.012 * Math.sin(k * 2 + i))); add(L, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 24, 0.007, 6), i % 2 ? dark : foil); }
  return root;
}

/** Payload bolted to the Husky's body group (its local frame is already three.js: x forward, y up, z right). */
export function buildRoverKit() {
  const [root, K] = zUp(), alu = dusty(std({ color: 0xa9adb2, metalness: 0.85, roughness: 0.4 }), 0.35), dark = dusty(std({ color: 0x1b1d20, roughness: 0.5, metalness: 0.3 }), 0.4), white = dusty(std({ color: 0xd4d2cc, roughness: 0.5 }), 0.42), glass = dusty(std({ color: 0x050608, roughness: 0.08 }), 0.06);
  const pv = dusty(std({ map: canvasTex(512, 384, (g, w, h) => cells(g, w, h, 10, 7)), roughness: 0.32, metalness: 0 }), 0.16, "m");
  add(K, new THREE.BoxGeometry(0.5, 0.52, 0.014), alu, [-0.1, 0, 0.256]); const p = add(K, new THREE.PlaneGeometry(0.49, 0.51), pv, [-0.1, 0, 0.2636]); p.castShadow = false;
  for (const x of [-0.32, 0.12]) for (const y of [-0.23, 0.23]) add(K, cylZ(0.008, 0.008, 0.02, 10), dark, [x, y, 0.242]);
  strut(K, [0.25, 0.17, 0.23], [0.25, 0.17, 0.53], 0.014, alu); add(K, cylZ(0.03, 0.03, 0.02), dark, [0.25, 0.17, 0.24]); add(K, new THREE.BoxGeometry(0.055, 0.19, 0.055), white, [0.25, 0.17, 0.555]);
  for (const d of [-0.065, 0.065]) { add(K, new THREE.CylinderGeometry(0.019, 0.021, 0.035, 20).rotateZ(-Math.PI / 2), dark, [0.29, 0.17 + d, 0.555]); add(K, new THREE.CircleGeometry(0.016, 20).rotateY(Math.PI / 2), glass, [0.3085, 0.17 + d, 0.555]); }
  add(K, new THREE.BoxGeometry(0.12, 0.17, 0.07), white, [0.26, -0.12, 0.268]); add(K, new THREE.BoxGeometry(0.03, 0.11, 0.035), dark, [0.325, -0.12, 0.262]);
  strut(K, [-0.31, -0.22, 0.24], [-0.33, -0.22, 0.72], 0.0035, dark); add(K, cylZ(0.012, 0.009, 0.05, 12), dark, [-0.31, -0.22, 0.26]);
  // front lidar (2D scanner like a SICK LMS1xx) on a bracket
  add(K, new THREE.BoxGeometry(0.05, 0.14, 0.012), alu, [0.485, 0, 0.0]); add(K, cylZ(0.045, 0.045, 0.045, 32), dark, [0.5, 0, 0.03]); add(K, cylZ(0.041, 0.041, 0.028, 32), glass, [0.5, 0, 0.066]); add(K, cylZ(0.045, 0.043, 0.022, 32), dark, [0.5, 0, 0.09]);
  for (let i = 0; i < 4; i++) add(K, cylZ(0.0135, 0.0135, 0.13, 16), alu, [0.2 + i * 0.034, 0.02, 0.3]); add(K, new THREE.BoxGeometry(0.15, 0.045, 0.05), dark, [0.25, 0.02, 0.262]);
  const c = [[0.25, 0.15, 0.25], [0.2, 0.08, 0.245], [0.24, -0.03, 0.25]].map((q) => new THREE.Vector3(...q)); add(K, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(c), 20, 0.005, 6), dark);
  return root;
}

/** Thin additive light column + blinking glow for a beacon mast. */
export function buildBeacon(color) {
  const g = new THREE.Group(), col = new THREE.Color(color), H = 16;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.03, H, 12, 1, true).translate(0, H / 2 + 1.95, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: col }, k: { value: 1 } },
    vertexShader: "varying float h; void main(){ h=(position.y-1.95)/16.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: "uniform vec3 c; uniform float k; varying float h; void main(){ gl_FragColor=vec4(c*k,.20*pow(max(0.,1.-h),1.6)); }" }));
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: canvasTex(64, 64, (x) => { const r = x.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.2, "rgba(255,255,255,.4)"); r.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = r; x.fillRect(0, 0, 64, 64); }), color: col, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  glow.position.y = 1.95; beam.renderOrder = glow.renderOrder = 8; beam.frustumCulled = false; g.add(beam, glow); g.userData = { beam, glow }; return g;
}

/** Layered mudstone slab with pale "leopard spots", like Perseverance's Cheyava Falls. */
export function buildSpottedRock(geo) {
  const t = canvasTex(512, 512, (g, w, h) => { g.fillStyle = "#b08a6c"; g.fillRect(0, 0, w, h); for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(${i % 3 ? "205,180,158" : "120,84,62"},${0.12 + Math.random() * 0.25})`; g.fillRect(0, Math.random() * h, w, 3 + Math.random() * 13); } for (let i = 0; i < 620; i++) { const x = Math.random() * w, y = Math.random() * h, r = 1 + Math.random() ** 2 * 3.4; g.fillStyle = "rgba(50,36,30,.85)"; g.beginPath(); g.ellipse(x, y, r * 1.35, r * 1.1, Math.random() * 3, 0, 7); g.fill(); g.fillStyle = "#d8c4ae"; g.beginPath(); g.ellipse(x, y, r * 0.85, r * 0.65, Math.random() * 3, 0, 7); g.fill(); } });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  const mat = atmo(std({ color: 0xffffff, roughness: 0.92 }), (s) => { s.uniforms.spotT = { value: t }; s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D spotT;").replace("#include <map_fragment>", "{ vec3 N=normalize(vWN); vec2 q=N.y>.6?vWP.xz*.9:vec2(vWP.x+vWP.z,vWP.y*2.5)*.9; float n=fb(vWP.xz*6.); diffuseColor.rgb=mix(texture2D(spotT,q).rgb,vec3(.335,.172,.090),smoothstep(.55,.8,n)*.4)*(.55+.8*fb(vWP.xz*21.+vWP.y*30.)); }"); }, "spot");
  mat.userData.tex = t; const m = new THREE.Mesh(geo, mat); m.scale.set(0.62, 0.13, 0.45); m.castShadow = m.receiveShadow = true; return m;
}
