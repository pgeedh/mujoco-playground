// Shared by the headless G1 checks: MuJoCo WASM + the real browser controller in node, no graphics.
//   const { ctl, data, step, pose, hold } = await setup({ flat: true, controller: "/path/to/other/controller.js" })
// flat: open floor without equipment, loose objects or steam (for controller measurements).
import { readFileSync } from "node:fs";
const root = new URL("../../web/", import.meta.url), S = "assets/scenes/g1_plant/";
export async function setup({ flat = false, wet = false, controller = new URL("src/robots/g1/controller.js", root).href } = {}) {
  const el = () => ({ style: {}, appendChild() {}, getContext: () => null, classList: { toggle() {} }, hidden: true });
  globalThis.window ||= { addEventListener() {}, innerWidth: 1280 }; globalThis.document ||= { createElement: el, getElementById: () => null, head: el(), body: el() };
  globalThis.fetch = async (u) => {
    u = String(u); let b = readFileSync(new URL(u.slice(u.indexOf("assets/")), root));
    if (flat && u.endsWith("plant_mission.json")) b = Buffer.from(JSON.stringify({ ...JSON.parse(b), props: [], jet_thrust: 0 }));
    return { ok: true, json: async () => JSON.parse(b), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) };
  };
  const mj = await (await import(new URL("node_modules/@mujoco/mujoco/mujoco.js", root))).default({ wasmBinary: readFileSync(new URL("node_modules/@mujoco/mujoco/mujoco.wasm", root)) });
  mj.FS.mkdir("/w"); mj.FS.mkdir("/w/assets");
  for (const f of JSON.parse(readFileSync(new URL(S + "manifest.json", root)))) if (/\.(xml|STL)$/.test(f)) mj.FS.writeFile("/w/" + f, new Uint8Array(readFileSync(new URL(S + f, root))));
  if (flat) mj.FS.writeFile("/w/plant.xml", `<mujoco><include file="g1_with_hands.xml"/><option cone="elliptic" impratio="3"/><worldbody><geom name="floor" type="plane" size="60 60 0.05" friction="0.8 0.005 0.0001"/>
    ${wet ? '<geom type="cylinder" size="1.15 0.001" pos="2.5 0 0.001" priority="2" friction="0.42 0.005 0.0001"/>' : ""}</worldbody></mujoco>`);
  const model = mj.MjModel.mj_loadXML("/w/plant.xml"), data = new mj.MjData(model), dt = model.opt.timestep;
  const { G1Controller } = await import(controller), ctl = new G1Controller(); ctl.bindModel(model, mj, null); await ctl.load();
  const m = ctl.mission; m.map.draw = m.map.show = () => {};
  const log = console.log; console.log = (...a) => { if (!String(a[0]).startsWith("[reset]")) log(...a); };
  const step = (n = 1) => { for (let i = 0; i < n; i++) { ctl.beforeStep(data, dt); mj.mj_step(model, data); } };
  const place = (x, y, yaw) => { data.qpos[0] = x; data.qpos[1] = y; data.qpos[3] = Math.cos(yaw / 2); data.qpos[6] = Math.sin(yaw / 2); mj.mj_forward(model, data); };
  return { mj, model, data, dt, ctl, m, step, place, pose: () => m._pose(data), hold: (...k) => { for (const q of Object.keys(ctl.keys)) ctl.keys[q] = false; for (const q of k) ctl.keys[q] = true; } };
}
