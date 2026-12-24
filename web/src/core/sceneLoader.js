// Downloads one scene into MuJoCo's virtual filesystem under /working/<dir>/ the first time it is opened.
// Production: one gzipped pack per scene (scripts/build.mjs; hosts do not compress STL/OBJ themselves).
// Development: the individual files listed in manifest.json.
const PACKS = typeof __SCENE_PACKS__ === "undefined" ? null : __SCENE_PACKS__;
const loaded = new Set(), data = new Map();

async function fetchPack(url, size, onProgress) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Failed to fetch ${url}: ${r.status}`);
  let got = 0;
  const count = new TransformStream({ transform(chunk, out) { got += chunk.byteLength; onProgress(Math.min(1, got / size), got / 1e6); out.enqueue(chunk); } });
  const buf = new Uint8Array(await new Response(r.body.pipeThrough(count).pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  // layout: uint32 header length, JSON [[name, bytes], ...], file contents back to back
  const n = new DataView(buf.buffer).getUint32(0, true), files = []; let at = 4 + n;
  for (const [name, len] of JSON.parse(new TextDecoder().decode(buf.subarray(4, 4 + n)))) { files.push([name, buf.subarray(at, at + len)]); at += len; }
  return files;
}

async function fetchFiles(dir, onProgress) {
  const base = `./assets/scenes/${dir}/`, manifest = await (await fetch(base + "manifest.json")).json();
  const files = new Array(manifest.length); let next = 0, done = 0, got = 0;
  const worker = async () => {
    while (next < manifest.length) {
      const i = next++, r = await fetch(base + manifest[i]);
      if (!r.ok) throw new Error(`Failed to fetch ${dir}/${manifest[i]}: ${r.status}`);
      files[i] = [manifest[i], new Uint8Array(await r.arrayBuffer())]; got += files[i][1].length; onProgress(++done / manifest.length, got / 1e6);
    }
  };
  await Promise.all([...Array(6)].map(worker));
  return files;
}

export async function downloadScene(mujoco, dir, onProgress = () => {}) {
  if (loaded.has(dir)) return;
  const files = PACKS ? await fetchPack(PACKS[dir].url, PACKS[dir].bytes, onProgress) : await fetchFiles(dir, onProgress);
  for (const [name, bytes] of files) {
    const parts = `${dir}/${name}`.split("/"); let at = "/working";
    for (const p of parts.slice(0, -1)) { at += "/" + p; if (!mujoco.FS.analyzePath(at).exists) mujoco.FS.mkdir(at); }
    mujoco.FS.writeFile(`/working/${dir}/${name}`, bytes);
    if (!/\.(stl|obj|xml)$/i.test(name)) data.set(`${dir}/${name}`, bytes);     // maps and mission data are read by the game too
  }
  loaded.add(dir);
}

/** A data file (json, heightfield, soil map) of a scene as an ArrayBuffer, without downloading it twice. */
export async function sceneFile(dir, name) {
  const b = data.get(`${dir}/${name}`);
  return b ? b.slice().buffer : (await fetch(`./assets/scenes/${dir}/${name}`)).arrayBuffer();
}
