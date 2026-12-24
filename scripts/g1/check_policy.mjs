// Compares the JavaScript policy with onnxruntime over a 200-step closed-loop sequence. usage: node scripts/g1/check_policy.mjs
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { WalkPolicy } from "../../web/src/robots/g1/policy.js";
const require = createRequire(new URL("../../web/package.json", import.meta.url));
const ort = require("onnxruntime-web/wasm"); ort.env.wasm.numThreads = 1;
const b = readFileSync(new URL("../../web/assets/policy/g1_walk_policy.onnx", import.meta.url)), ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
const js = new WalkPolicy(ab), s = await ort.InferenceSession.create(new Uint8Array(ab));
let h = new Float32Array(64), c = new Float32Array(64), worst = 0;
for (let k = 0; k < 200; k++) {
  const obs = Float32Array.from({ length: 47 }, (_, i) => Math.sin(k * 0.13 * (1 + i * 0.07) + i) * (i % 3 ? 0.4 : 1));
  const r = await s.run({ obs: new ort.Tensor("float32", obs, [1, 47]), h_in: new ort.Tensor("float32", h, [1, 1, 64]), c_in: new ort.Tensor("float32", c, [1, 1, 64]) });
  h = Float32Array.from(r.h_out.data); c = Float32Array.from(r.c_out.data);
  js.run(obs).forEach((v, i) => { worst = Math.max(worst, Math.abs(v - r.action.data[i])); });
}
const t = performance.now(); for (let k = 0; k < 2000; k++) js.run(new Float32Array(47)); 
console.log("max |js - onnxruntime| over 200 steps:", worst.toExponential(2), "| js", ((performance.now() - t) / 2000 * 1000).toFixed(0), "us per step");
process.exit(worst < 1e-3 ? 0 : 1);
