// Look of the containment-breach mission: a white BSL-4 suite under sealed ceiling luminaires, swept by a red alarm beacon.
// Room geometry is in room.js, labware in labware.js, signage and screens in textures.js. Physics stays in biolab.xml.
import * as THREE from "three";
import { Visuals } from "../../core/render/visuals.js";
import { Particles } from "../../core/render/particles.js";
import { Screen, epoxy, biohazardSign, canvasTexture } from "./textures.js";
import { V, buildTube, buildRack, buildCase, buildButton, buildAirlock, buildProps, std, creaseNormals } from "./labware.js";
import { ROOM, PANELS, sharedMaterials, buildRoom, loadProps } from "./room.js";

// Panda finish: satin moulded covers, matte black polymer, anodised flange.
const white = { color: 0xd9dcde, roughness: 0.36, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.3 };
export const MATERIALS = {
  white, off_white: { ...white, color: 0xcdd2d5, roughness: 0.42 }, black: { color: 0x15161a, roughness: 0.55, metalness: 0 }, light_blue: { color: 0x0f7fb8, roughness: 0.4 },
  green: { color: 0x052411, emissive: 0x3dff8c, emissiveIntensity: 1.5, roughness: 0.4 },
  floor: (p) => new THREE.MeshPhysicalMaterial({ ...p, color: 0xffffff, ...epoxy([5, 5]), roughness: 0.75, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.22 }),
};
const CAPS = [0xc4161c, 0xc4161c, 0xc4161c, 0x1c8f4a], BEACON = [-0.885, 0.44, 0.4];
const _q = new THREE.Quaternion(), _a = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3();

export class FrankaVisuals extends Visuals {
  constructor(demo) {
    super(demo);
    const P = this.pipeline; P.renderer.localClippingEnabled = true; P.renderer.toneMappingExposure = 0.88;
    Object.assign(P.look, { aoRadius: 0.18, aoIntensity: 1, bloom: 0.12, bloomThreshold: 1.1, vignette: 0.22, saturation: 1.24, contrast: 1.1, grain: 0.018 });
    this.scene.background = new THREE.Color(0x07090b);
    this.ctl = demo.controller; this.time = 0; this.hist = [];
  }

  async load() {
    this._environment(); this._lights();
    const done = new Set(); for (const n of ["white", "off_white", "black"]) for (const m of this.geoms(n)) if (!m.geometry.index && !done.has(m.geometry)) { done.add(m.geometry); creaseNormals(m.geometry); }
    const M = this.M = sharedMaterials(); M.signTex = biohazardSign();
    this.screens = { main: new Screen(768, 448, (g, w, h) => this._mainScreen(g, w, h), 8), side: new Screen(512, 296, (g, w, h) => this._sideScreen(g, w, h), 2), bsc: new Screen(384, 118, (g, w, h) => this._bscScreen(g, w, h), 1) };
    buildRoom(this.root, M, this.screens);
    const body = (n) => Object.values(this.demo.bodies).find((b) => b && b.name === n);
    this.tubes = CAPS.map((c, i) => buildTube(body(`tube${i}`), i, c));
    buildRack(body("rack"), [-0.12, -0.04, 0.04, 0.12]); buildCase(body("case"), body("case_lid"), { hx: 0.115, hy: 0.085, h: 0.105 });
    this.button = buildButton(body("button_base"), body("seal_button")); this.led = buildAirlock(body("airlock"));
    buildProps(Object.fromEntries(["tipbox", "wipes", "petri0", "petri1", "bottle", "marker"].map((n) => [n, body(n)])));
    for (const b of Object.values(this.demo.bodies)) if (b && b.bodyID) b.traverse((o) => { if (o.isMesh && o.bodyID === undefined) o.bodyID = b.bodyID; });   // mouse dragging
    this._beacon(); this._spills(); this._armLeds();
    await loadProps(this.root, new URL("../../../assets/textures/franka/", import.meta.url).href);
  }

  /** Image-based light captured from a simplified copy of this room, so reflections show the real luminaires and walls. */
  _environment() {
    const s = new THREE.Scene(), { x, y0, y1, h } = ROOM, c = V(0, (y0 + y1) / 2, h / 2 - 0.9);
    const box = new THREE.Mesh(new THREE.BoxGeometry(2 * x, h, y1 - y0), [0xc4c9cb, 0xc4c9cb, 0xc0c5c8, 0x89959a, 0xb8bec1, 0xc4c9cb].map((k) => new THREE.MeshBasicMaterial({ color: k, side: THREE.BackSide }))); box.position.copy(c); s.add(box);
    const add = (w, d, hh, p, col, k) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k) })); m.position.copy(V(p[0], p[1], p[2] - 0.9)); s.add(m); };
    for (const [px, py] of PANELS) add(1.15, 0.27, 0.02, [px, py, h - 0.02], 0xf2f8ff, 16);
    add(1.9, 1.0, 0.05, [0, 0, 0.1], 0x6d7274, 1); add(2.8, 0.6, 0.8, [0.9, 1.44, 0.45], 0x55595c, 1); add(1.1, 0.3, 0.6, [-1.62, 1.1, 1.3], 0xe4f4ff, 1.6);
    this.pipeline.envFromScene(s, { intensity: 0.5, sigma: 0.01 }); s.traverse((o) => { if (o.geometry) { o.geometry.dispose(); [].concat(o.material).forEach((m) => m.dispose()); } });
  }

  _lights() {
    // One shadowed cone per luminaire: overlapping penumbrae read as a large soft source.
    for (const [i, [x, y]] of PANELS.entries()) {
      const l = new THREE.SpotLight(0xf3f8ff, i < 2 ? 12.5 : 10, 0, 1.12, 1, 2); l.position.copy(V(x * 0.95, y, ROOM.h - 0.05)); l.target.position.copy(V(x * 0.2, y * 0.1, 0.3)); l.castShadow = true;
      l.shadow.mapSize.set(1536, 1536); l.shadow.camera.near = 0.5; l.shadow.camera.far = 5; l.shadow.bias = -0.0003; l.shadow.normalBias = 0.012; this.root.add(l, l.target);
    }
  }

  _beacon() {
    const g = this.beacon = new THREE.Group(); g.position.copy(V(...BEACON)); this.root.add(g);
    const add = (geo, mat, y, p = g) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = !mat.transparent; p.add(m); return m; };
    add(new THREE.CylinderGeometry(0.012, 0.012, 0.24, 20), this.M.chrome, 0.12); add(new THREE.CylinderGeometry(0.034, 0.038, 0.01, 32), this.M.dark, 0.005); add(new THREE.CylinderGeometry(0.034, 0.03, 0.03, 32), this.M.dark, 0.25);
    this.dome = std({ color: 0xd01208, transparent: true, opacity: 0.5, roughness: 0.12, emissive: 0xff1c0a, emissiveIntensity: 0.6, depthWrite: false }); add(new THREE.CapsuleGeometry(0.029, 0.03, 10, 32), this.dome, 0.292);
    this.rotor = new THREE.Group(); this.rotor.position.y = 0.295; g.add(this.rotor);
    const lamp = add(new THREE.SphereGeometry(0.011, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 0.8, 0.4) }), 0, this.rotor); lamp.castShadow = false;
    // the reflector throws two opposite beams
    this.beams = [0, Math.PI].map((a) => { const l = new THREE.SpotLight(0xff1e10, 14, 7, 0.42, 0.75, 1.5); l.position.copy(V(BEACON[0], BEACON[1], BEACON[2] + 0.295)); this.root.add(l, l.target); l.userData.a = a; return l; });
    const cone = new THREE.ConeGeometry(0.5, 1.5, 40, 1, true).translate(0, -0.75, 0).rotateZ(Math.PI / 2);
    this.haze = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0.05 } },
      vertexShader: "varying float d; varying vec3 n, v; void main(){ d=length(position)/1.6; vec4 p=modelViewMatrix*vec4(position,1.); n=normalize(normalMatrix*normal); v=normalize(-p.xyz); gl_Position=projectionMatrix*p; }",
      fragmentShader: "uniform float k; varying float d; varying vec3 n, v; void main(){ float f=pow(abs(dot(normalize(n),normalize(v))),2.); gl_FragColor=vec4(vec3(1.,.09,.04)*k*f*pow(1.-clamp(d,0.,1.),2.),1.); }" });
    for (const a of [0, Math.PI]) { const m = new THREE.Mesh(cone, this.haze); m.rotation.y = a; m.renderOrder = 8; this.rotor.add(m); }
    this.glow = new THREE.PointLight(0xff2412, 0.25, 2.2, 1.8); this.glow.position.copy(V(BEACON[0], BEACON[1] - 0.05, BEACON[2] + 0.36)); this.root.add(this.glow);
  }

  _spills() {
    // Leaked medium: a thin glossy puddle. One belongs to the accident in the story, the others appear under burst tubes.
    const shape = (seed) => { const s = new THREE.Shape(), n = 48; for (let k = 0; k <= n; k++) { const a = (k / n) * Math.PI * 2, r = 1 + 0.22 * Math.sin(a * 2 + seed) + 0.13 * Math.sin(a * 3 + seed * 2.1) + 0.06 * Math.sin(a * 7 + seed); s[k ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r); } return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2); };
    const mat = std({ color: 0xa81238, transparent: true, opacity: 0.72, roughness: 0.03, clearcoat: 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    const mk = (seed) => { const m = new THREE.Mesh(shape(seed), mat); m.receiveShadow = true; m.renderOrder = 1; this.root.add(m); return m; };
    const old = mk(1.3); old.position.copy(V(-0.80, 0.33, 0.4012)); old.scale.set(0.062, 1, 0.042); for (const [x, y, r] of [[-0.71, 0.30, 0.008], [-0.735, 0.375, 0.005], [-0.87, 0.28, 0.006]]) { const d = mk(x * 9); d.position.copy(V(x, y, 0.4012)); d.scale.set(r, 1, r); }
    this.puddles = this.tubes.map((_, i) => { const m = mk(i * 1.7 + 0.4); m.visible = false; return m; });
    this.drops = new Particles({ max: 160, color: 0xa81238, opacity: 0.9, size: [0.012, 0.018], life: 0.7, drag: 0.4, gravity: -9.8, floor: null }); this.root.add(this.drops.points);
  }

  _armLeds() { this.leds = [[], []]; for (const m of this.geoms("green")) { const n = m.parent && m.parent.name; if (n) this.leds[n.startsWith("r_") ? 1 : 0].push(m.material); } }

  update(data, dt) {
    this.time += dt; const c = this.ctl, t = this.time;
    // beacon: 1.1 rev/s, off once the case is sealed
    const alarm = c.sealed ? 0 : 1; this.rotor.rotation.y = t * 4.4; this.haze.uniforms.k.value = 0.10 * alarm; this.rotor.visible = !!alarm;
    for (const l of this.beams) { const a = this.rotor.rotation.y + l.userData.a; l.intensity = 14 * alarm; l.target.position.set(l.position.x + Math.cos(a), l.position.y - 0.03, l.position.z - Math.sin(a)); }
    const facing = Math.pow(Math.abs(Math.sin(this.rotor.rotation.y + 0.6)), 6); this.dome.emissiveIntensity = alarm * (0.35 + 2.4 * facing); this.glow.intensity = alarm * (0.08 + 0.35 * facing);
    const armed = c.secured.size === 4 && c.lid === "open"; this.button.emissiveIntensity = c.sealed ? 0.02 : armed ? 0.6 + 0.9 * (0.5 + 0.5 * Math.sin(t * 7)) : 0.08;
    this.leds.forEach((L, i) => L.forEach((m) => { m.emissiveIntensity = c.active === i ? 2.2 : 0.25; }));
    this.tubes.forEach((T, i) => this._liquid(data, dt, T, c.tubes[i], i)); this.drops.update(dt);
    const f = (a) => c.tubes.reduce((s, q) => s + (c._held(data, ...c._pos(data, q.body)) ? q.force : 0), 0) * (a ? 1 : 1);
    this._ht = (this._ht || 0) + dt; if (this._ht > 0.1) { this._ht = 0; this.hist.push([f(), c.tubes.reduce((s, q) => s + Math.abs(data.qpos[q.sloshQ]), 0) * 250]); if (this.hist.length > 120) this.hist.shift(); }
    for (const s of Object.values(this.screens)) s.update(dt);
  }

  /** Free surface through the tube centre (half full), tilted by the simulated slosh mass. */
  _liquid(data, dt, T, tube, i) {
    const lost = tube.burst;
    if (lost !== T.lost) { T.lost = lost; T.level = lost ? T.level ?? 0 : 0; if (lost) { const p = T.body.position; for (let k = 0; k < 40; k++) this.drops.emit(p.x, p.y, p.z, (Math.random() - 0.5) * 1.4, Math.random() * 1.1, (Math.random() - 0.5) * 1.4, { size: 0.5 + Math.random() }); this.puddles[i].scale.setScalar(0.001); } this.puddles[i].visible = lost; T.liquid.forEach((m) => { m.visible = true; }); }
    if (lost) { T.level = Math.min(1, (T.level || 0) + dt * 0.9); const p = T.body.position, d = this.puddles[i], bench = Math.abs(p.x) < 0.95 && Math.abs(p.z) < 0.5 && p.y > 0.35; if (T.level < 0.3) d.position.set(p.x, bench ? 0.4016 : 0.0016, p.z); const s = 0.055 * Math.sqrt(T.level); d.scale.set(s, 1, s * 0.8); if (T.level >= 1) T.liquid.forEach((m) => { m.visible = false; }); }
    _q.copy(T.body.quaternion); _a.set(1, 0, 0).applyQuaternion(_q); _c.copy(T.body.position);
    // apparent gravity along the axis = true gravity + whatever keeps the liquid mass off its static position
    const k = 114, g = 9.81, lim = 0.022, eq = Math.max(-lim, Math.min(lim, (-g * _a.y) / k)), dev = data.qpos[tube.sloshQ] - eq;
    T.s = (T.s || 0) + (dev - (T.s || 0)) * Math.min(1, dt * 25); const tilt = Math.max(-0.45, Math.min(0.45, (k * T.s) / g));
    _n.set(0, 1, 0).addScaledVector(_a, -tilt).normalize(); T.plane.normal.copy(_n).negate(); T.plane.constant = _n.dot(_c) - (lost ? 0.013 * T.level : 0.0005);
  }

  // ---- instrument screens ----
  _mainScreen(g, w, h) {
    const c = this.ctl, bench = this.demo.bench, left = Math.max(0, 240 - (bench.time || 0)), F = "Helvetica, Arial"; g.fillStyle = "#071018"; g.fillRect(0, 0, w, h); g.fillStyle = c.sealed ? "#0f7a43" : "#a3160f"; g.fillRect(0, 0, w, 58); g.fillStyle = "#fff"; g.font = `bold 32px ${F}`; g.textAlign = "left"; g.fillText(c.sealed ? "CONTAINED" : "CONTAINMENT BREACH", 20, 41);
    g.textAlign = "right"; g.fillText(`PURGE ${String(Math.floor(left / 60)).padStart(2, "0")}:${String(Math.floor(left % 60)).padStart(2, "0")}`, w - 20, 41); g.textAlign = "left";
    const chart = (y, name, unit, idx, max, col) => { g.strokeStyle = "#1c3444"; g.lineWidth = 1; for (let k = 0; k <= 4; k++) { g.beginPath(); g.moveTo(20, y + 22 + k * 27); g.lineTo(w - 230, y + 22 + k * 27); g.stroke(); } g.fillStyle = "#8fb4c6"; g.font = `20px ${F}`; g.fillText(name, 20, y + 14); g.strokeStyle = col; g.lineWidth = 3; g.beginPath(); this.hist.forEach((p, k) => { const x = 20 + (k / 119) * (w - 250), v = Math.min(1, p[idx] / max); g[k ? "lineTo" : "moveTo"](x, y + 130 - v * 106); }); g.stroke(); const last = this.hist.at(-1); g.fillStyle = col; g.font = `bold 26px ${F}`; g.textAlign = "right"; g.fillText(`${last ? last[idx].toFixed(1) : 0} ${unit}`, w - 236, y + 14); g.textAlign = "left"; };
    chart(80, "Grip contact force", "N", 0, 80, "#4fd1ff"); chart(250, "Sample agitation", "mm", 1, 22, "#ff7da0");
    c.tubes.forEach((t, i) => { const y = 80 + i * 74, ok = c.secured.has(t.name), bad = c.fallen.has(t.name); g.fillStyle = ok ? "#0f5a35" : bad ? "#6a1510" : "#142a38"; g.fillRect(w - 206, y, 186, 60); g.fillStyle = "#e9f4f8"; g.font = `bold 22px ${F}`; g.fillText(`NX-7 / ${"ABCD"[i]}`, w - 192, y + 26); g.font = `18px ${F}`; g.fillStyle = "#a9c6d2"; g.fillText(ok ? "secured" : bad ? "LOST" : "exposed", w - 192, y + 49); });
    g.fillStyle = "#8fb4c6"; g.font = `20px ${F}`; g.fillText(`Interlock ${c.lid.toUpperCase()}    Active arm ${c.active ? "RIGHT" : "LEFT"}`, 20, h - 16);
  }
  _sideScreen(g, w, h) {
    const F = "Helvetica, Arial", t = this.time, wob = (a, b) => (a + b * Math.sin(t * 0.7 + a)).toFixed(1); g.fillStyle = "#0a141b"; g.fillRect(0, 0, w, h); g.fillStyle = "#17384a"; g.fillRect(0, 0, w, 40); g.fillStyle = "#dcecf3"; g.font = `bold 22px ${F}`; g.fillText("SUITE 4-C  AIR HANDLING", 14, 28);
    [["Room pressure", `-${wob(62.5, 1.8)} Pa`, "#5fe39a"], ["Air changes", `${wob(18.2, 0.3)} /h`, "#5fe39a"], ["HEPA exhaust dP", `${wob(248, 3)} Pa`, "#5fe39a"], ["Temperature", `${wob(20.9, 0.1)} °C`, "#5fe39a"], ["Airborne agent", this.ctl.sealed ? "falling" : "DETECTED", this.ctl.sealed ? "#5fe39a" : "#ff5a46"]].forEach(([n, v, col], k) => { const y = 78 + k * 46; g.fillStyle = "#93b2c0"; g.font = `21px ${F}`; g.textAlign = "left"; g.fillText(n, 16, y); g.fillStyle = col; g.font = `bold 23px ${F}`; g.textAlign = "right"; g.fillText(v, w - 16, y); g.textAlign = "left"; });
  }
  _bscScreen(g, w, h) { g.fillStyle = "#061014"; g.fillRect(0, 0, w, h); g.fillStyle = "#59e0ff"; g.font = "bold 40px Helvetica, Arial"; g.fillText(`${(0.52 + 0.01 * Math.sin(this.time)).toFixed(2)} m/s`, 16, 50); g.font = "22px Helvetica, Arial"; g.fillStyle = "#8fc7d6"; g.fillText("inflow · sash OK · UV off", 16, 92); }

  dispose() { this.pipeline.renderer.localClippingEnabled = false; this.drops.dispose(); super.dispose(); }
}
