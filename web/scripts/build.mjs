// Production build into dist/: bundled + minified code, one gzipped pack per scene, content-hashed names so
// everything in dist/build can be cached forever (see vercel.json).
import { build } from "esbuild";
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";

const OUT = "dist", hash = (b) => createHash("sha256").update(b).digest("hex").slice(0, 10), mb = (n) => (n / 1e6).toFixed(1) + " MB";
rmSync(OUT, { recursive: true, force: true }); mkdirSync(`${OUT}/build`, { recursive: true });

// 1. Static assets, except the scene sources (packed below).
cpSync("assets", `${OUT}/assets`, { recursive: true, filter: (s) => !s.includes(".DS_Store") && !/assets\/scenes\/[^/]+\/(assets|.*\.xml|manifest\.json)/.test(s) });
cpSync("favicon.ico", `${OUT}/favicon.ico`);

// 2. Scenes: [uint32 header length][JSON [[name, bytes]...]][contents], gzipped.
const packs = {};
for (const dir of readdirSync("assets/scenes")) {
  const base = `assets/scenes/${dir}`; if (!existsSync(`${base}/manifest.json`)) continue;
  const files = JSON.parse(readFileSync(`${base}/manifest.json`)).map((n) => [n, readFileSync(`${base}/${n}`)]);
  const head = Buffer.from(JSON.stringify(files.map(([n, b]) => [n, b.length]))), len = Buffer.alloc(4); len.writeUInt32LE(head.length);
  const raw = Buffer.concat([len, head, ...files.map(([, b]) => b)]), gz = gzipSync(raw, { level: 9 }), name = `${dir}-${hash(gz)}.pack`;
  writeFileSync(`${OUT}/build/${name}`, gz); packs[dir] = { url: `./build/${name}`, bytes: gz.length };
  console.log(`${dir}: ${files.length} files, ${mb(raw.length)} -> ${mb(gz.length)}`);
}

// 3. Code. The engine and each robot become separate chunks that load on demand.
const wasm = readFileSync("node_modules/@mujoco/mujoco/mujoco.wasm"), wasmName = `mujoco-${hash(wasm)}.wasm`;
writeFileSync(`${OUT}/build/${wasmName}`, wasm);
const result = await build({
  entryPoints: ["src/main.js"], bundle: true, splitting: true, format: "esm", minify: true, target: "es2022", metafile: true,
  outdir: `${OUT}/build`, entryNames: "[name]-[hash]", chunkNames: "[name]-[hash]", legalComments: "none", logLevel: "warning",
  external: ["module", "fs", "path", "url", "crypto", "node:*", "worker_threads", "ws"],      // Node-only branches of the Emscripten loader
  define: { __MUJOCO_WASM__: JSON.stringify(`./${wasmName}`), __SCENE_PACKS__: JSON.stringify(packs), "process.env.NODE_ENV": '"production"' },
});
const outs = Object.entries(result.metafile.outputs), [entry, info] = outs.find(([, o]) => o.entryPoint === "src/main.js");
const rel = (p) => "./" + p.replace(`${OUT}/`, ""), statics = info.imports.filter((i) => i.kind === "import-statement" && !i.external).map((i) => rel(i.path));
writeFileSync(`${OUT}/index.html`, readFileSync("index.html", "utf8").replace(/<!-- dev:start[\s\S]*dev:end -->/,
  [...statics.map((s) => `<link rel="modulepreload" href="${s}">`), `<script type="module" src="${rel(entry)}"></script>`].join("\n        ")));

const size = (d) => readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? size(`${d}/${e.name}`) : statSync(`${d}/${e.name}`).size), 0);
console.log(`home page script ${(info.bytes / 1024).toFixed(0)} KB, all code ${mb(outs.reduce((n, [, o]) => n + o.bytes, 0))}, dist/ ${mb(size(OUT))}`);
