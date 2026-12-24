// MJCF material -> physically based three.js material.
// A mission can override any MuJoCo material by name through `MATERIALS` in robots/*/visuals.js:
//   { steel: { roughness: 0.3, metalness: 1, color: 0xc0c4c8 }, floor: (params) => new THREE.MeshStandardMaterial(...) }
// Plain objects are MeshPhysicalMaterial parameters merged over the MJCF values; functions build the material themselves.
import * as THREE from "three";

export function makeMaterial(name, { color, texture, emission, shininess, metallic, roughness }, overrides = {}) {
  const c = new THREE.Color().setRGB(color[0], color[1], color[2], THREE.SRGBColorSpace);   // MJCF colours are authored as display colours
  const params = {
    color: c, transparent: color[3] < 1, opacity: color[3],
    roughness: roughness >= 0 ? roughness : THREE.MathUtils.clamp(1 - 0.8 * shininess, 0.15, 1),
    metalness: metallic >= 0 ? metallic : 0,
  };
  if (texture) params.map = texture;
  if (emission > 0) { params.emissive = c.clone(); params.emissiveIntensity = emission * 2; }
  if (params.transparent) params.depthWrite = false;
  const o = overrides[name];
  if (typeof o === "function") return o(params);
  return new THREE.MeshPhysicalMaterial(o ? { ...params, ...o } : params);
}
