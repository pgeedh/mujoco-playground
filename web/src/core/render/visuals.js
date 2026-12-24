// Base class for a mission's look (robots/*/visuals.js): owns every light, sky, prop and effect it adds, and removes them again.
//   constructor(demo): cheap setup | async load(): textures / HDRIs | update(data, dt): once per rendered frame | dispose()
// this.root holds everything added; use this.mats(name) / this.geoms(name) to reach the MuJoCo-built meshes.
import * as THREE from "three";

export class Visuals {
  constructor(demo) { this.demo = demo; this.pipeline = demo.pipeline; this.scene = demo.scene; this.root = new THREE.Group(); this.root.name = "visuals"; this.scene.add(this.root); }
  async load() {}
  update(data, dt) {}
  /** Meshes built from MuJoCo geoms that use the MJCF material `name`. */
  geoms(name) { const out = []; this.demo.mujocoRoot.traverse((o) => { if (o.isMesh && o.userData.material === name) out.push(o); }); return out; }
  mats(name) { return this.geoms(name).map((m) => m.material); }
  /** Directional sun / key light with a tight, high resolution shadow frustum. */
  sun(color, intensity, pos, { size = 12, map = 2048, near = 0.5, far = 80, bias = -0.0002, normalBias = 0.02 } = {}) {
    const l = new THREE.DirectionalLight(color, intensity); l.position.set(...pos); l.castShadow = true;
    const c = l.shadow.camera; c.left = c.bottom = -size; c.right = c.top = size; c.near = near; c.far = far;
    l.shadow.mapSize.set(map, map); l.shadow.bias = bias; l.shadow.normalBias = normalBias; this.root.add(l, l.target); return l;
  }
  dispose() {
    this.root.removeFromParent();
    this.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); for (const m of [].concat(o.material || [])) { for (const v of Object.values(m)) if (v && v.isTexture) v.dispose(); m.dispose(); } if (o.shadow && o.shadow.map) o.shadow.map.dispose(); });
  }
}
