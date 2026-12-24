// Look of the Mars mission: late-afternoon sun through a dusty sky, layered terrain, lander, rover kit, dust and dust devils.
import * as THREE from "three";
import { Visuals } from "../../core/render/visuals.js";
import { Particles } from "../../core/render/particles.js";
import { atmo, dusty, skyMaterial, SUN3 } from "./atmosphere.js";
import { MarsTerrain, SHADOW_R } from "./terrain.js";
import { buildLander, buildRoverKit, buildBeacon, buildSpottedRock } from "./props.js";

const pbr = (o, dust) => (p) => dusty(new THREE.MeshPhysicalMaterial({ ...p, ...o }), dust);
export const MATERIALS = {
  husky_yellow: pbr({ color: 0xe0a010, roughness: 0.38, metalness: 0, clearcoat: 0.4, clearcoatRoughness: 0.35 }, 0.42),
  husky_black: pbr({ color: 0x17181a, roughness: 0.52, metalness: 0.35 }, 0.42),
  steel: pbr({ color: 0x8f9296, roughness: 0.42, metalness: 0.8 }, 0.5),
  tire: pbr({ color: 0x111112, roughness: 0.88, metalness: 0 }, 0.55),
  mast: pbr({ color: 0xc2c4c8, roughness: 0.4, metalness: 0.8 }, 0.35),
  sample_mat: pbr({ color: 0xc8cacf, roughness: 0.25, metalness: 0.95 }, 0.1),
};
const BEACONS = { beacon_alpha: 0x2f86ff, beacon_sample: 0x25ff86, beacon_home: 0xffc02e };

export class MarsVisuals extends Visuals {
  async load() {
    const { root, scene, pipeline, demo } = this, ctl = this.ctl = demo.controller;
    pipeline.renderer.toneMapping = THREE.ACESFilmicToneMapping; pipeline.renderer.toneMappingExposure = 1.15;
    Object.assign(pipeline.look, { aoRadius: 0.3, aoIntensity: 0.9, bloom: 0.12, bloomRadius: 0.6, bloomThreshold: 1.6, grain: 0.03, vignette: 0.22, saturation: 0.82, contrast: 1.03 });
    scene.background = new THREE.Color(0.45, 0.28, 0.16); scene.fog = new THREE.FogExp2(new THREE.Color(0.52, 0.33, 0.2), 0.0034);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(560, 48, 32), skyMaterial(true)); this.sky.frustumCulled = false; this.sky.renderOrder = -10; this.sky.userData.noAO = true; root.add(this.sky);
    const es = new THREE.Scene(), em = skyMaterial(false), eg = new THREE.SphereGeometry(50, 32, 24); es.add(new THREE.Mesh(eg, em)); pipeline.envFromScene(es, { intensity: 0.85 }); em.dispose(); eg.dispose();
    this.key = this.sun(new THREE.Color(1.0, 0.84, 0.66), 4.6, [0, 0, 0], { size: SHADOW_R, map: pipeline.quality === "low" ? 2048 : 4096, near: 1, far: 90, bias: -0.0003, normalBias: 0.012 });
    this.terrain = new MarsTerrain(this); await this.terrain.load();

    const m = ctl.mission, body = (n) => Object.values(demo.bodies).find((b) => b && b.name === n);
    const lander = buildLander(); lander.position.set(m.lander[0], ctl._ground(...m.lander), -m.lander[1]); root.add(lander);
    this.husky = body("husky"); this.kit = buildRoverKit(); this.husky.add(this.kit);
    this.beacons = Object.entries(BEACONS).map(([n, c]) => { const g = buildBeacon(c); root.add(g); return [g, body(n)]; });
    this.spot = buildSpottedRock(this.terrain.geos[4]); root.add(this.spot);

    const lit = new THREE.Color(0.50, 0.30, 0.175);
    this.dust = new Particles({ max: 700, color: lit, opacity: 0.16, size: [0.05, 0.42], life: 1.3, drag: 1.3, gravity: -1.6 });
    this.grit = new Particles({ max: 400, color: new THREE.Color(0.26, 0.145, 0.085), opacity: 0.75, size: [0.014, 0.018], life: 0.9, drag: 0.05, gravity: -3.71 });
    this.haze = new Particles({ max: 160, color: lit, opacity: 0.05, size: [0.7, 2.6], life: 5, drag: 0.4, gravity: 0 });
    this.devil = new Particles({ max: 2200, color: new THREE.Color(0.66, 0.44, 0.28), opacity: 0.13, size: [1.3, 3.4], life: 2.6, drag: 0.25, gravity: 0.4 });
    for (const p of [this.dust, this.grit, this.haze, this.devil]) root.add(p.points);
    const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(270 * 3), 3)); lg.setDrawRange(0, 0);
    this.lidar = new THREE.Points(lg, new THREE.PointsMaterial({ color: new THREE.Color(0.35, 0.95, 0.85), size: 2, sizeAttenuation: false, transparent: true, opacity: 0.55, depthWrite: false, fog: false })); this.lidar.frustumCulled = false; root.add(this.lidar);
    for (const n of ["mast", "strobe_a", "strobe_s", "strobe_h"]) for (const g of this.geoms(n)) g.userData.noAO = true;
    this._t = 0; this.ready = true;                              // the render loop may already be calling update() while we load
  }

  update(data, dt) {
    const { ctl } = this; if (!this.ready || !ctl.weather) return; this._t += dt;
    const p = ctl._pose(data), cam = this.demo.camera.position, paused = this.demo.params.paused, d = paused ? 0 : dt; this.sky.position.copy(cam);
    // sun follows the rover (or a free camera far from it), snapped to shadow texels so edges do not crawl
    const near = Math.hypot(cam.x - p.x, cam.z + p.y) < 12, t = this.key.target.position, s = (2 * SHADOW_R) / 512; t.set(near ? p.x : cam.x, p.z, near ? -p.y : cam.z);
    if (!near) { const f = new THREE.Vector3(); this.demo.camera.getWorldDirection(f); t.x += f.x * 9; t.z += f.z * 9; } t.set(Math.round(t.x / s) * s, Math.round(t.y / s) * s, Math.round(t.z / s) * s); this.key.position.copy(t).addScaledVector(SUN3, 45);
    this.terrain.update(data, p); this.terrain.uniforms.uFocus.value.copy(t);
    for (const [g, b] of this.beacons) { g.position.copy(b.position); const pulse = Math.pow(Math.max(0, Math.sin(this._t * 2.6 + g.position.x)), 12), far = g.position.distanceTo(cam); g.userData.glow.quaternion.copy(this.demo.camera.quaternion); g.userData.glow.scale.setScalar((0.12 + 0.5 * pulse) * Math.max(1, far / 14)); g.userData.beam.material.uniforms.k.value = 0.55 + 0.7 * pulse; g.userData.beam.scale.set(Math.max(1, far / 22), 1, Math.max(1, far / 22)); }
    const sb = this.beacons[1][1].position, sy = ctl._ground(sb.x - 0.75, -sb.z + 0.7); this.spot.position.set(sb.x - 0.75, sy + 0.05, sb.z - 0.7);
    const hits = ctl.slam.lastHits, lp = this.lidar.geometry.attributes.position, n = Math.min(270, hits.length); for (let i = 0; i < n; i++) lp.setXYZ(i, hits[i][0], p.z + 0.05, -hits[i][1]); lp.needsUpdate = true; this.lidar.geometry.setDrawRange(0, n);
    this._dust(ctl, p, d);
  }

  _dust(ctl, p, dt) {
    const W = ctl.weather, wind = this._w || (this._w = new THREE.Vector3()); wind.set(W.wind[0] * 0.35, 0, -W.wind[1] * 0.35); const R = Math.random, c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    if (dt > 0) {
      ctl.terra.wheels.forEach((w, i) => {
        if (!w.contact) return; const om = Math.abs(ctl._om ? ctl._om[i] : ctl.speed / 0.165) * 0.165, dig = w.slipLP * om, soft = (0.35 + 0.65 * w.soil[0]) * (1 - 0.9 * w.soil[1]), rate = (om * 7 + dig * 60) * soft;
        for (let q = rate * dt * 2.2; R() < q; q--) { const back = -Math.sign(ctl.v || 1), y = w.p[2] - 0.13; this.dust.emit(w.p[0] + back * c * 0.12, y, -(w.p[1] + back * s * 0.12), back * c * om * 0.45 + (R() - 0.5) * 0.35, 0.15 + R() * 0.45 + dig * 0.7, -back * s * om * 0.45 + (R() - 0.5) * 0.35, { life: 0.8 + R() * 1.1, size: 0.6 + R() * 0.9 }); }
        for (let q = dig * soft * 160 * dt; R() < q; q--) { const back = -Math.sign(ctl.v || 1); this.grit.emit(w.p[0] + back * c * 0.14 + (R() - 0.5) * 0.08, w.p[2] - 0.12, -(w.p[1] + back * s * 0.14) + (R() - 0.5) * 0.08, back * c * (0.4 + R()) * om, 0.4 + R() * 0.9, -back * s * (0.4 + R()) * om, { size: 0.6 + R() * 1.1 }); }
      });
      if (R() < Math.max(0, W.speed - 6) * 1.1 * dt) { const a = R() * 6.28, q = 4 + R() * 16, x = p.x + q * Math.cos(a), y = p.y + q * Math.sin(a); this.haze.emit(x, ctl._ground(x, y) + 0.25, -y, wind.x, 0.03, wind.z, { size: 0.6 + R() * 0.8 }); }
      for (const v of W.devils) for (let q = 420 * v.strength * dt; R() < q; q--) {
        const h = Math.pow(R(), 1.5), a = R() * 6.283, rr = v.r * (0.3 + 0.8 * h) * (0.6 + 0.5 * R()), ox = Math.sin(h * 3 + W.t * 0.5 + v.phase) * h * 1.6, x = v.x + ox + rr * Math.cos(a), y = v.y + rr * Math.sin(a), vt = v.spin * v.vmax * 0.13 / (1 + h);
        this.devil.emit(x, ctl._ground(Math.max(-30, Math.min(30, v.x)), Math.max(-30, Math.min(30, v.y))) + 0.2 + h * v.h, -y, -Math.sin(a) * vt + wind.x * 0.8, 1.2 + 1.6 * R(), -Math.cos(a) * vt + wind.z * 0.8, { size: (0.35 + 1.1 * h) * (0.6 + v.r * 0.4), life: 1.2 + R() * 1.8 });
      }
    }
    this.dust.update(dt, wind); this.grit.update(dt); this.haze.update(dt, wind); this.devil.update(dt);
  }

  dispose() { if (this.kit) { this.kit.removeFromParent(); this.root.add(this.kit); } if (this.terrain && this.terrain.tracks) this.terrain.dispose(); for (const p of [this.dust, this.grit, this.haze, this.devil]) if (p) p.dispose(); super.dispose(); }
}
