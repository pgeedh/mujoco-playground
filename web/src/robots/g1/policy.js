// The G1 walking policy (LSTM 47 -> 64, ELU MLP 64 -> 32 -> 12) evaluated synchronously in plain JavaScript from the
// weights stored in the ONNX file. Running it inside the physics step, at exactly 50 Hz of simulated time, makes the
// simulation deterministic: with an async runtime the action arrives a variable number of physics steps late.
// scripts/g1/check_policy.mjs compares it with onnxruntime.

/** Reads the float tensors of an ONNX file (just enough protobuf for this). */
function readTensors(buf) {
  const u8 = new Uint8Array(buf), out = [];
  const varint = (s) => { let r = 0, m = 1, b; do { b = u8[s.p++]; r += (b & 127) * m; m *= 128; } while (b & 128); return r; };
  const fields = function* (s, end) {
    while (s.p < end) {
      const key = varint(s), f = Math.floor(key / 8), w = key & 7;
      if (w === 0) yield [f, varint(s), 0, 0];
      else if (w === 2) { const n = varint(s), a = s.p; s.p = a + n; yield [f, null, a, a + n]; }
      else if (w === 5) s.p += 4; else if (w === 1) s.p += 8; else throw new Error("bad protobuf");
    }
  };
  const tensor = (a, b) => {
    const dims = []; let raw = null, type = 0;
    for (const [f, v, x, y] of fields({ p: a }, b)) {
      if (f === 1) { if (v !== null) dims.push(v); else { const s = { p: x }; while (s.p < y) dims.push(varint(s)); } }
      else if (f === 2) type = v; else if ((f === 9 || f === 4) && y > x) raw = buf.slice(x, y);
    }
    if (type === 1 && raw) out.push({ dims, data: new Float32Array(raw) });
  };
  for (const [f, , a, b] of fields({ p: 0 }, u8.length)) if (f === 7)                      // ModelProto.graph
    for (const [g, , c, d] of fields({ p: a }, b)) {
      if (g === 5) tensor(c, d);                                                           // GraphProto.initializer
      if (g === 1) for (const [n, , e, h] of fields({ p: c }, d)) if (n === 5)              // NodeProto.attribute.t (Constant nodes)
        for (const [q, , i, j] of fields({ p: e }, h)) if (q === 5 && j > i) tensor(i, j);
    }
  return out;
}

export class WalkPolicy {
  constructor(buf) {
    const t = readTensors(buf), get = (...d) => { const m = t.find((x) => x.dims.length === d.length && x.dims.every((v, i) => v === d[i])); if (!m) throw new Error(`policy tensor ${d} missing`); return m.data; };
    this.W = get(1, 256, 47); this.R = get(1, 256, 64); this.B = get(1, 512);
    this.w1 = get(32, 64); this.b1 = get(32); this.w2 = get(12, 32); this.b2 = get(12);
    this.h = new Float32Array(64); this.c = new Float32Array(64);
    this.g = new Float64Array(256); this.y = new Float64Array(32); this.action = new Float32Array(12);
  }
  reset() { this.h.fill(0); this.c.fill(0); this.action.fill(0); }
  /** One 50 Hz step: Float32Array(47) -> Float32Array(12) (reused). */
  run(obs) {
    const { W, R, B, h, c, g, y } = this, sig = (x) => 1 / (1 + Math.exp(-x));
    for (let i = 0; i < 256; i++) {
      let s = B[i] + B[256 + i];
      for (let j = 0, k = i * 47; j < 47; j++) s += W[k + j] * obs[j];
      for (let j = 0, k = i * 64; j < 64; j++) s += R[k + j] * h[j];
      g[i] = s;
    }
    for (let i = 0; i < 64; i++) {                                                         // ONNX gate order: input, output, forget, cell
      c[i] = sig(g[128 + i]) * c[i] + sig(g[i]) * Math.tanh(g[192 + i]);
      h[i] = sig(g[64 + i]) * Math.tanh(c[i]);
    }
    for (let i = 0; i < 32; i++) { let s = this.b1[i]; for (let j = 0; j < 64; j++) s += this.w1[i * 64 + j] * h[j]; y[i] = s > 0 ? s : Math.exp(s) - 1; }
    for (let i = 0; i < 12; i++) { let s = this.b2[i]; for (let j = 0; j < 32; j++) s += this.w2[i * 32 + j] * y[j]; this.action[i] = s; }
    return this.action;
  }
}
