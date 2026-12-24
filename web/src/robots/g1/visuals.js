// The look of the reactor hall: procedural plant (hall.js), epoxy floor with planar reflections (surfaces.js), high-bay
// lighting with volumetric cones, alarm beacons, steam, loose objects, survey flags and a camera that follows the robot.
import * as THREE from "three";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { Visuals } from "../../core/render/visuals.js";
import { Particles } from "../../core/render/particles.js";
import { HallBuilder, V } from "./hall.js";
import { loadMaterials, signAtlas, floorMaterial, trefoil } from "./surfaces.js";

export const MATERIALS = {
  metal: { color: new THREE.Color(0.58, 0.6, 0.62), roughness: 0.38, metalness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.35 },
  black: { color: new THREE.Color(0.022, 0.023, 0.026), roughness: 0.42, metalness: 0.25, clearcoat: 0.3, clearcoatRoughness: 0.3 },
};
const BEACONS = [[-0.25, -4.65, 2.02], [4.0, 8.7, 4.6], [20.7, 2.2, 5.2], [10.5, -8.7, 6.4]];

/** Vertex-clustering simplification: snaps vertices to a grid of `cell` metres and drops collapsed triangles. The CAD meshes
 * spend 30 000 triangles on a fingertip; at 1.5 mm nothing visible changes and every render pass gets much cheaper. */
function simplify(src, cell) {
  const p = src.attributes.position, ix = src.index, n = ix ? ix.count : p.count, ids = new Map(), sum = [], tri = [], seen = new Set();
  const id = (i) => { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = (Math.round(x / cell) + 2048) * 16777216 + (Math.round(y / cell) + 2048) * 4096 + Math.round(z / cell) + 2048; let v = ids.get(k); if (v === undefined) { v = sum.length / 4; ids.set(k, v); sum.push(0, 0, 0, 0); } sum[v * 4] += x; sum[v * 4 + 1] += y; sum[v * 4 + 2] += z; sum[v * 4 + 3]++; return v; };
  for (let t = 0; t < n; t += 3) { const a = id(ix ? ix.getX(t) : t), b = id(ix ? ix.getX(t + 1) : t + 1), c = id(ix ? ix.getX(t + 2) : t + 2); if (a === b || b === c || a === c) continue; const m = Math.min(a, b, c), k = m === a ? `${a},${b},${c}` : m === b ? `${b},${c},${a}` : `${c},${a},${b}`; if (!seen.has(k)) { seen.add(k); tri.push(a, b, c); } }
  const pos = new Float32Array(tri.length * 3); tri.forEach((v, i) => { for (let k = 0; k < 3; k++) pos[i * 3 + k] = sum[v * 4 + k] / sum[v * 4 + 3]; });
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(tri.length * 2), 2)); return toCreasedNormals(g, 0.7);
}

export class G1Visuals extends Visuals {
  async load() {
    const demo = this.demo, cfg = this.cfg = demo.controller?.mission?.cfg || (await (await fetch("./assets/scenes/g1_plant/plant_mission.json")).json()), L = this.pipeline.look;
    this.mission = null; Object.assign(L, { aoRadius: 0.55, aoIntensity: 1, bloom: 0.22, bloomRadius: 0.65, bloomThreshold: 1.1, vignette: 0.32, grain: 0.022, contrast: 1.07, saturation: 1.1 });
    this.pipeline.renderer.toneMappingExposure = 1.32; this.baseGrain = L.grain;
    const [mats] = await Promise.all([loadMaterials(), this.pipeline.loadHDRI("./assets/textures/g1/hall.hdr", { intensity: 0.35 })]);
    this.m = mats; this.signs = signAtlas(); const hall = new HallBuilder(mats, this.signs); hall.build(cfg, this.root); this.bolts = hall.boltMesh;
    for (const m of this.geoms("floor")) m.visible = false;
    const [x0, x1, y0, y1] = cfg.bounds, fg = new THREE.PlaneGeometry(x1 - x0 + 0.6, y1 - y0 + 0.6), uv = fg.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * (x1 - x0), uv.getY(i) * (y1 - y0));
    this.floor = new THREE.Mesh(fg, floorMaterial(mats.floorTex, cfg)); this.floor.rotation.x = -Math.PI / 2; this.floor.position.copy(V((x0 + x1) / 2, (y0 + y1) / 2, 0)); this.floor.receiveShadow = true; this.root.add(this.floor);
    this._controlRoom(); this._robot(); this._lights(hall.lampPos); this._props(); this._screens();
    this.steam = new Particles({ max: 1100, color: 0xdfe7ec, opacity: 0.2, size: [0.05, 0.95], life: 2.3, drag: 2.6, gravity: 0.75, light: 0.62 }); this.mist = new Particles({ max: 60, color: 0xaebbc4, opacity: 0.02, size: [2, 4], life: 14, drag: 0.1, gravity: 0, light: 0.6 }); this.root.add(this.steam.points, this.mist.points);
    this.flags = new THREE.Group(); this.root.add(this.flags); this._emit = 0; this._t = 0; this._mirrorSetup(); this._cam = null;
    // capture the finished hall as its own reflection environment
    const hidden = [this.steam.points, this.mist.points]; hidden.forEach((o) => (o.visible = false)); this.scene.fog = null;
    const rt = this.pipeline.pmrem.fromScene(this.scene, 0.01, 0.1, 60, { position: V(3.5, 0.6, 2.4), size: 256 }); this.pipeline._setEnv(rt, 1); hidden.forEach((o) => (o.visible = true));
    this.loaded = true; this.scene.background = new THREE.Color(0x101418); this.scene.fog = new THREE.FogExp2(0x222a30, 0.014);
  }

  /** The lit control room behind the west window, painted once and shown as an emissive pane. */
  _controlRoom() {
    const c = document.createElement("canvas"); c.width = 1024; c.height = 384; const g = c.getContext("2d"), q = g.createLinearGradient(0, 0, 0, 384); q.addColorStop(0, "#6e6250"); q.addColorStop(0.45, "#a8916c"); q.addColorStop(1, "#2a231b"); g.fillStyle = q; g.fillRect(0, 0, 1024, 384);
    g.fillStyle = "#fff3d8"; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(70 + i * 200, 24); g.lineTo(180 + i * 200, 24); g.lineTo(170 + i * 195, 44); g.lineTo(84 + i * 195, 44); g.fill(); }
    g.fillStyle = "#3b4644"; g.fillRect(0, 120, 1024, 130); for (let i = 0; i < 260; i++) { g.fillStyle = ["#42d67a", "#ffb03a", "#ff4a36", "#9fd8ff", "#1c2422", "#1c2422"][i % 6]; g.fillRect(12 + (i * 53) % 1000, 132 + ((i * 29) % 7) * 16, 7, 5); }
    for (let i = 0; i < 7; i++) { g.fillStyle = "#0b1d27"; g.fillRect(40 + i * 140, 238, 104, 62); g.strokeStyle = "#52c7ee"; g.lineWidth = 2; g.beginPath(); for (let k = 0; k < 12; k++) g.lineTo(46 + i * 140 + k * 8, 272 + Math.sin(k * 1.7 + i) * 16); g.stroke(); }
    g.fillStyle = "#15110d"; g.fillRect(0, 300, 1024, 84); g.filter = "blur(2px)"; g.fillStyle = "#0e0c0a"; for (const x of [250, 690]) { g.beginPath(); g.arc(x, 196, 24, 0, 7); g.fill(); g.beginPath(); g.ellipse(x, 292, 56, 74, 0, 0, 7); g.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(new THREE.PlaneGeometry(4.7, 1.7), new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.08, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 1.25 })); m.position.copy(V(this.cfg.bounds[0] + 0.135, 5.5, 4.4)); m.rotation.y = Math.PI / 2; this.root.add(m);
  }

  _robot() {
    const { model } = this.demo, names = new Uint8Array(model.names), str = (a) => { let e = a; while (names[e]) e++; return new TextDecoder().decode(names.subarray(a, e)); };
    const lite = new Map();
    this.demo.mujocoRoot.traverse((o) => {
      if (!o.isMesh || o.userData.geomId === undefined || model.geom_type[o.userData.geomId] !== 7) return;
      const n = str(model.name_meshadr[model.geom_dataid[o.userData.geomId]]), m = o.material;
      if (o.geometry.attributes.position.count > 15000) { if (!lite.has(o.geometry)) lite.set(o.geometry, simplify(o.geometry, /hand|wrist|rubber/.test(n) ? 0.0015 : 0.002)); o.geometry = lite.get(o.geometry); }
      if (n === "head_link") Object.assign(m, { roughness: 0.12, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04 });
      else if (/hand_(thumb|middle|index)|wrist|rubber/.test(n)) { m.color.setRGB(0.07, 0.074, 0.08); m.roughness = 0.5; }
      else if (/hip_pitch|shoulder_pitch|waist|ankle_pitch/.test(n)) { m.color.setRGB(0.16, 0.165, 0.175); m.metalness = 0.75; m.roughness = 0.36; }
    });
    for (const g of lite.keys()) g.dispose();
    const torso = this.demo.bodies[this.demo.torsoBodyId ?? -1] || this.demo.bodies[this.demo.mujoco.mj_name2id(model, this.demo.mujoco.mjtObj.mjOBJ_BODY.value, "torso_link")];
    this.torso = torso;
    const lamp = this.headlamp = new THREE.SpotLight(0xe9f2ff, 9, 11, 0.5, 0.7, 1.7); lamp.position.set(0.1, 0.36, 0); lamp.target.position.set(3, -0.35, 0); torso.add(lamp, lamp.target);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.01, 20), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xdfeaff, emissiveIntensity: 5 })); lens.rotation.z = Math.PI / 2; for (const z of [-0.045, 0.045]) { const l = lens.clone(); l.position.set(0.088, 0.31, z); torso.add(l); }
  }

  _lights(lamps) {
    this.root.add(new THREE.HemisphereLight(0xb9c9d6, 0x5a5650, 0.9));
    this.key = this.sun(0xe8f0ff, 1.7, [0, 11, 0], { size: 9, map: 2048, far: 30, normalBias: 0.03, bias: -0.0004 }); this.key.shadow.radius = 5;
    lamps.forEach(([x, y, z], i) => {
      if (i === 2 || i === 5 || i === 8) { const s = new THREE.SpotLight(0xe4eeff, 380, 18, 0.85, 0.85, 1.9); s.position.copy(V(x, y, z)); s.target.position.copy(V(x, y * 0.85, 0)); this.root.add(s, s.target); }
    });
    // visible light shafts under every high-bay
    this.shaft = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.FrontSide, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 } },
      vertexShader: "varying vec3 vN,vP; varying float vH; void main(){ vH=uv.y; vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }",
      fragmentShader: "uniform float t; varying vec3 vN,vP; varying float vH; void main(){ vec3 v=normalize(cameraPosition-vP); float e=pow(abs(dot(normalize(vN),v)),3.2); float n=.75+.25*sin(vP.x*1.3+vP.y*.9+t*.3)*sin(vP.z*1.7-t*.2); gl_FragColor=vec4(vec3(.62,.74,.9)*e*n*pow(clamp(vH,0.,1.),1.7)*.075*smoothstep(1.5,8.,distance(cameraPosition,vP)),1.); }" });
    const cone = new THREE.CylinderGeometry(0.36, 3.0, 8.6, 40, 1, true); const shafts = new THREE.InstancedMesh(cone, this.shaft, lamps.length); lamps.forEach(([x, y, z], i) => shafts.setMatrixAt(i, new THREE.Matrix4().setPosition(V(x, y, z - 4.25)))); shafts.userData.noAO = true; shafts.renderOrder = 5; shafts.frustumCulled = false; this.root.add(shafts); this.shafts = shafts;
    // rotating alarm beacons
    const dome = new THREE.LatheGeometry([[0.085, 0], [0.085, 0.09], [0.07, 0.14], [0.035, 0.17], [0.0001, 0.175]].map((p) => new THREE.Vector2(...p)), 28);
    this.beacons = BEACONS.map((p, i) => {
      const g = new THREE.Group(); g.position.copy(V(...p)); const base = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.07, 28), this.m.black); base.position.y = -0.035; const mat = this.m.beacon.clone(); g.add(base, new THREE.Mesh(dome, mat)); this.root.add(g);
      let spot = null; if (i === 0) { spot = new THREE.SpotLight(0xff2010, 0, 16, 0.55, 0.9, 1.6); spot.position.set(0, 0.1, 0); g.add(spot, spot.target); } return { g, mat, spot, phase: i * 1.7 };
    });
    const tl = new THREE.PointLight(0x7fd8ff, 2.2, 4, 2); tl.position.copy(V(this.cfg.terminal[0], this.cfg.terminal[1] + 0.3, 1.45)); this.root.add(tl);
  }

  _props() {
    const { mujoco, model, bodies } = this.demo, m = this.m, shadow = (g) => g.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }), lathe = (p, mat, seg = 40) => new THREE.Mesh(new THREE.LatheGeometry(p.map((q) => new THREE.Vector2(...q)), seg), mat);
    const label = document.createElement("canvas"); label.width = label.height = 256; const g2 = label.getContext("2d"); g2.fillStyle = "#e0a512"; g2.fillRect(0, 0, 256, 256); trefoil(g2, 128, 112, 78, "#7d1257"); g2.fillStyle = "#111"; g2.font = "bold 30px Arial"; g2.textAlign = "center"; g2.fillText("RADIOACTIVE WASTE", 128, 232, 240); const lt = new THREE.CanvasTexture(label); lt.colorSpace = THREE.SRGBColorSpace; const lm = new THREE.MeshStandardMaterial({ map: lt, roughness: 0.5 });
    for (const { name, kind } of this.cfg.props) {
      const body = bodies[mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_BODY.value, name)]; if (!body) continue; const g = new THREE.Group();
      if (kind === "cone") {
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.034, 0.38), m.rubber); base.position.y = 0.017; const R = (y) => 0.143 - ((y - 0.034) / 0.67) * 0.113, seg = (a, b, mat, o = 0) => g.add(lathe([[R(a) + o, a], [R(b) + o, b]], mat));
        g.add(base); seg(0.034, 0.704, m.orange); seg(0.3, 0.4, m.reflective, 0.0025); seg(0.47, 0.54, m.reflective, 0.0025); g.add(lathe([[0.17, 0.034], [0.165, 0.05], [0.142, 0.055]], m.orange), lathe([[0.03, 0.704], [0.022, 0.71], [0.02, 0.6]], m.black));
      } else if (kind === "drum") {
        g.add(lathe([[0.0001, 0.02], [0.27, 0.02], [0.285, 0], [0.29, 0.02], [0.28, 0.04], [0.28, 0.27], [0.292, 0.29], [0.28, 0.31], [0.28, 0.57], [0.292, 0.59], [0.28, 0.61], [0.28, 0.84], [0.29, 0.86], [0.285, 0.88], [0.27, 0.86], [0.0001, 0.855]], m.yellow, 56));
        const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.2825, 0.2825, 0.22, 24, 1, true, 2.6, 0.8), lm); wrap.position.y = 0.44; const bung = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 16), m.dark); bung.position.set(0.18, 0.865, 0); g.add(wrap, bung);
      } else { const b = (w, h, d, y, mat) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); q.position.y = y; g.add(q); return q; }; b(0.54, 0.16, 0.26, 0.08, m.red); b(0.53, 0.05, 0.25, 0.19, m.red); b(0.54, 0.008, 0.262, 0.163, m.black); b(0.3, 0.018, 0.025, 0.252, m.black); for (const x of [-0.15, 0.15]) b(0.02, 0.04, 0.02, 0.232, m.stainless).position.x = x; for (const x of [-0.17, 0.17]) { const q = b(0.05, 0.05, 0.01, 0.16, m.stainless); q.position.set(x, 0.16, 0.133); } }
      shadow(g); body.add(g);
    }
  }

  _screens() {
    const [x, y] = this.cfg.terminal; this.screens = [-0.42, 0.42].map((o) => {
      const c = document.createElement("canvas"); c.width = 640; c.height = 400; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.45), new THREE.MeshStandardMaterial({ color: 0x050505, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 1.5, roughness: 0.15 })); s.position.copy(V(x + o, y - 0.138, 1.37)); s.rotation.y = Math.PI; this.root.add(s); return { c, t, g: c.getContext("2d") };
    }); this.hist = []; this._screenT = 0;
  }
  _drawScreens(mi) {
    const [A, B] = this.screens, g = A.g, h = B.g, rate = mi.reading; this.hist.push(rate); if (this.hist.length > 120) this.hist.shift();
    g.fillStyle = "#04121a"; g.fillRect(0, 0, 640, 400); g.fillStyle = "#c4281c"; g.fillRect(0, 0, 640, 52); g.fillStyle = "#fff"; g.font = "bold 30px Menlo, monospace"; g.fillText("UNIT 3  PRIMARY LEAK", 18, 37); g.fillStyle = "#7fe3ff"; g.font = "24px Menlo, monospace";
    [`ROBOT DOSE RATE  ${rate.toFixed(rate < 10 ? 1 : 0)} Gy/h`, `ABSORBED         ${mi.absorbed.toFixed(2)} / ${mi.cfg.budget_gy} Gy`, `FLAGS PLACED     ${mi.tags.length} / 3`, `RCS PRESSURE     ${(148.2 + Math.sin(this._t * 0.7) * 1.4).toFixed(1)} bar`, `HALL HUMIDITY    ${(81 + Math.sin(this._t * 0.2) * 2).toFixed(0)} %`].forEach((s, i) => g.fillText(s, 24, 100 + i * 36));
    g.strokeStyle = "#ffb52e"; g.lineWidth = 3; g.beginPath(); this.hist.forEach((v, i) => g.lineTo(24 + i * 5, 385 - Math.min(1, Math.log10(Math.max(v, 0.4) / 0.4) / 4) * 105)); g.stroke(); A.t.needsUpdate = true;
    const [x0, x1, y0, y1] = this.cfg.bounds, X = (x) => ((x - x0) / (x1 - x0)) * 600 + 20, Y = (y) => 385 - ((y - y0) / (y1 - y0)) * 340; h.fillStyle = "#04121a"; h.fillRect(0, 0, 640, 400); h.strokeStyle = "#1e6d86"; h.fillStyle = "#0c3443"; h.lineWidth = 2; h.strokeRect(20, 45, 600, 340);
    for (const s of this.cfg.shapes) { h.beginPath(); if (s.t === "circle") h.arc(X(s.x), Y(s.y), s.r * 25, 0, 7); else h.rect(X(s.x0), Y(s.y1), (s.x1 - s.x0) * 25, (s.y1 - s.y0) * 18.9); h.fill(); h.stroke(); }
    h.fillStyle = "#7fe3ff"; h.font = "bold 24px Menlo, monospace"; h.fillText("REACTOR HALL  EL. +0.0", 20, 32); for (const c of this.cfg.candidates) { h.fillStyle = Math.sin(this._t * 6) > 0 ? "#ff5340" : "#5a1a14"; h.beginPath(); h.arc(X(c.x), Y(c.y), 8, 0, 7); h.fill(); } h.fillStyle = "#fff"; const p = this.torso.position; h.beginPath(); h.arc(X(p.x), Y(-p.z), 7, 0, 7); h.fill(); B.t.needsUpdate = true;
  }

  _flag(tag, n) {
    const g = new THREE.Group(), pole = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.012, 1.45, 12), this.m.reflective), base = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.05, 28), this.m.rubber); pole.position.y = 0.75; base.position.y = 0.025;
    const c = document.createElement("canvas"); c.width = 256; c.height = 176; const k = c.getContext("2d"); k.fillStyle = "#ffcf1a"; k.fillRect(0, 0, 256, 176); trefoil(k, 90, 92, 62, "#6d0f4c"); k.fillStyle = "#111"; k.font = "bold 110px Arial"; k.fillText(n, 172, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.33, 16, 8).translate(0.24, 0, 0), new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: 0.8, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.12 })); cloth.position.y = 1.29; cloth.userData.p0 = cloth.geometry.attributes.position.array.slice();
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.016, 14, 10), this.m.ledA); led.position.y = 1.485; g.add(pole, base, cloth, led); g.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); g.userData = { tag, cloth }; const yaw = tag.yaw || 0; g.position.copy(V(tag.x + 0.25 * Math.cos(yaw) - 0.5 * Math.sin(yaw), tag.y + 0.25 * Math.sin(yaw) + 0.5 * Math.cos(yaw), 0)); g.rotation.y = 0.6; return g;
  }
  _syncFlags(tags) {
    const ch = this.flags.children; for (let i = ch.length - 1; i >= 0; i--) if (tags[i] !== ch[i].userData.tag) { const g = ch[i]; this.flags.remove(g); g.userData.cloth.geometry.dispose(); g.userData.cloth.material.map.dispose(); }
    while (ch.length < tags.length) this.flags.add(this._flag(tags[ch.length], ch.length + 1));
    for (const g of ch) { const a = g.userData.cloth.geometry.attributes.position, p0 = g.userData.cloth.userData.p0; for (let i = 0; i < a.count; i++) { const x = p0[i * 3]; a.setZ(i, Math.sin(x * 11 - this._t * 5 + p0[i * 3 + 1] * 3) * 0.035 * (x / 0.48)); a.setY(i, p0[i * 3 + 1] - 0.05 * (x / 0.48) ** 2); } a.needsUpdate = true; g.userData.cloth.geometry.computeVertexNormals(); }
  }

  _mirrorSetup() { this.mirrorCam = new THREE.PerspectiveCamera(); this.mirror = new THREE.WebGLRenderTarget(512, 288, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 0 }); }
  /** Ambient occlusion at half resolution: indistinguishable here (it is blurred anyway) and several ms cheaper. */
  _tuneAO() { const g = this.pipeline.gtao, c = this.pipeline.renderer.domElement, w = Math.round(c.width * 0.5); if (g && g.width !== w) g.setSize(w, Math.round(c.height * 0.5)); }
  _renderMirror() {
    const r = this.pipeline.renderer, u = this.floor.material.userData.uniforms, on = this.pipeline.quality === "high"; r.shadowMap.autoUpdate = false; if ((this._n = (this._n || 0) + 1) % 2) r.shadowMap.needsUpdate = true;   // shadows at half rate: the key light moves slowly
    u.uMirror.value = on ? 1 : 0; if (!on) return;
    const c = this.demo.camera, m = this.mirrorCam; c.updateMatrixWorld();
    m.projectionMatrix.copy(c.projectionMatrix); m.projectionMatrixInverse.copy(c.projectionMatrixInverse); m.near = c.near; m.far = c.far; m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false;
    // proper rotation (no handedness flip): mirror the pose, then flip the image vertically in the lookup matrix
    const e = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld), f = new THREE.Vector3(0, 0, -1).transformDirection(c.matrixWorld), up = new THREE.Vector3(0, 1, 0).transformDirection(c.matrixWorld); e.y *= -1; f.y *= -1; up.y *= -1;
    m.matrixWorld.lookAt(e, e.clone().add(f), up); m.matrixWorld.setPosition(e); m.matrix.copy(m.matrixWorld); m.matrixWorldInverse.copy(m.matrixWorld).invert(); u.uMirrorM.value.multiplyMatrices(m.projectionMatrix, m.matrixWorldInverse);
    u.tMirror.value = null; const skip = [this.floor, this.mist.points, this.shafts, this.bolts].filter(Boolean); skip.forEach((o) => (o.visible = false)); const old = r.getRenderTarget(); r.setRenderTarget(this.mirror); r.render(this.scene, m); r.setRenderTarget(old); skip.forEach((o) => (o.visible = true)); u.tMirror.value = this.mirror.texture;
  }

  /** Third-person camera: keeps the orbit offset while the robot walks and turns, and pulls in when equipment is in the way. */
  _follow(dt) {
    const d = this.demo, p = this.torso.position, q = this.torso.quaternion; if (d.cameraMode !== "third" || d.storyboard.active) { this._cam = null; return; }
    const yaw = Math.atan2(-(2 * (q.x * q.z - q.w * q.y)), 1 - 2 * (q.y * q.y + q.z * q.z)), T = d.controls.target; let s = this._cam;
    if (!s || s.target.distanceToSquared(T) > 1e-6 || !s.pos) { if (Math.hypot(T.x - p.x, T.z - p.z) > 5) { this._cam = null; return; } this._cam = { k: 1, yaw, p: p.clone(), target: T.clone(), pos: d.camera.position.clone() }; return; }
    if (d.params.paused) return;
    const off = d.camera.position.clone().sub(T).divideScalar(s.k); let dy = yaw - s.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)) * Math.min(1, dt * 2.2); s.yaw += dy;
    const step = p.clone().sub(s.p); step.y = 0; if (step.length() > 1.5) s.p.copy(p); else s.p.addScaledVector(step, Math.min(1, dt * 6)).setY(p.y);
    // the point looked at sits ahead of the robot in its heading frame
    if (!s.rel) s.rel = T.clone().sub(p).applyAxisAngle(UP, -s.yaw).setY(T.y);
    off.applyAxisAngle(UP, dy);
    // once the player moves, settle from the establishing shot into an over-the-shoulder view (then the orbit is theirs)
    if (d.controller.anyInput && !(s.settle >= 1)) { const a = s.settle || 0; s.settle = Math.min(1, a + dt / 1.8); const e = (x) => x * x * (3 - 2 * x), w = a >= 1 ? 1 : (e(s.settle) - e(a)) / (1 - e(a)); s.rel.lerp(SHOULDER, w); off.lerp(BEHIND.clone().applyAxisAngle(UP, s.yaw), w); }
    T.copy(s.rel).setY(0).applyAxisAngle(UP, s.yaw).add(s.p).setY(s.rel.y);
    const [x0, x1, y0, y1] = this.cfg.bounds, o = T, free = (k) => { const x = o.x + off.x * k, z = o.z + off.z * k, y = -z, h = o.y + off.y * k; if (x < x0 + 0.35 || x > x1 - 0.35 || y < y0 + 0.35 || y > y1 - 0.35) return false; for (const c of this.cfg.shapes) { if (h > (c.name === "Control terminal" ? 1.7 : 4)) continue; if (c.t === "circle" ? Math.hypot(x - c.x, y - c.y) < c.r + 0.25 : x > c.x0 - 0.25 && x < c.x1 + 0.25 && y > c.y0 - 0.25 && y < c.y1 + 0.25) return false; } return true; };
    // walk outward from the robot, not from the look-at point, so that equipment behind the target does not matter
    const L = off.length(); const kr = Math.min(1, Math.max(0.2, (T.distanceTo(p) + 0.4) / L)); let k = kr; for (; k < 1; k += 0.04) if (!free(k)) break; k = Math.min(1, Math.max(kr, k - 0.04)); s.k += (k - s.k) * Math.min(1, dt * (k < s.k ? 14 : 2.5));
    d.camera.position.copy(T).addScaledVector(off, s.k); d.camera.lookAt(T); s.target.copy(T); s.pos.copy(d.camera.position);
  }

  update(data, dt) {
    const mi = this.demo.controller && this.demo.controller.mission; if (!this.loaded || !mi || !mi.sources) return; this._t += dt; const t = this._t;
    this._follow(dt); const p = this.torso.position; this.key.target.position.set(p.x + 1, 0, p.z); this.key.position.set(p.x - 2.6, 11.5, p.z + 3.4); this.key.target.updateMatrixWorld();
    const paused = this.demo.params.paused && !this.demo.storyboard.active ? 0 : 1;
    this._emit += dt * paused; for (; this._emit > 0; this._emit -= 1 / 62) for (const c of this.cfg.candidates) { const v = 6.5 + Math.random() * 3.5, j = () => (Math.random() - 0.5) * 1.3; if (Math.random() < 0.9) this.steam.emit(c.x + c.dir[0] * 0.1, c.z + c.dir[2] * 0.1, -(c.y + c.dir[1] * 0.1), c.dir[0] * v + j(), c.dir[2] * v + j() * 0.7, -c.dir[1] * v + j(), { life: 1.4 + Math.random() * 1.3, size: 0.7 + Math.random() * 0.6 }); }
    if (Math.random() < dt * 4) this.mist.emit(Math.random() * 22 - 2, 0.8 + Math.random() * 3, Math.random() * 16 - 8, (Math.random() - 0.5) * 0.2, 0.02, (Math.random() - 0.5) * 0.2);
    this.steam.update(dt * paused); this.mist.update(dt * paused); this.shaft.uniforms.t.value = t;
    for (const b of this.beacons) { const a = t * 4.2 + b.phase, f = Math.max(0, Math.cos(a)); b.mat.emissiveIntensity = 1.5 + 14 * f ** 4; if (b.spot) { b.spot.intensity = 20; b.spot.target.position.set(Math.cos(a) * 4, -0.5, Math.sin(a) * 4); } }
    this._screenT += dt; if (this._screenT > 0.2) { this._screenT = 0; this._drawScreens(mi); }
    this._syncFlags(mi.tags); const hit = Math.min(1, Math.log10(1 + mi.doseRate / 60) / 1.8); this.pipeline.look.grain = this.baseGrain + 0.16 * hit * hit;       // gamma hits speckle the camera sensor
    this._tuneAO(); this._renderMirror();
  }
  dispose() { const s = this.pipeline.renderer.shadowMap; s.autoUpdate = true; super.dispose(); this.steam?.dispose(); this.mist?.dispose(); this.mirror?.dispose(); if (this.m) for (const m of Object.values(this.m)) if (m.dispose) m.dispose(); }
}
const UP = new THREE.Vector3(0, 1, 0), SHOULDER = new THREE.Vector3(1.0, 0.95, 0), BEHIND = new THREE.Vector3(-3.5, 0.72, 0.55);
