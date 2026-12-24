import * as THREE from "three";

// Angle-weighted smooth normals that keep machined edges: faces meeting at more than `limit` radians stay sharp.
// Expects a non-indexed geometry.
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
