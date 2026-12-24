// Renders the story films between chapters from the real game: one fixed simulation step per frame, scripted cameras.
//   node scripts/dev/film.mjs <framesDir> <shot> [everyNth]     then: python3 scripts/dev/encode_films.py <framesDir>
// Camera keys are MuJoCo coordinates [eye, target]; `prep` runs in the page first and may return values used as `v`.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(new URL("../../web/package.json", import.meta.url))("playwright-core");
const G = "const g=(x,y)=>ctl._ground(x,y), p=ctl._pose(data);";
const SHOTS = {
  // Chapter 1 -> 2
  a1: { env: "rover", n: 130, prep: `${G} const [hx,hy]=ctl.home; ctl._setPose(data,hx+5.5,hy+1.2,Math.atan2(-1.6,-5.5)); for(let i=0;i<500;i++){ctl.beforeStep(data,.004);demo.mujoco.mj_step(demo.model,data);} ctl.keys.KeyW=true; return {x:hx,y:hy,z:g(hx,hy)}`,
    cam: (v) => [[[v.x + 3.0, v.y - 2.6, v.z + 0.5], [v.x + 4.6, v.y + 1.0, v.z + 0.45]], [[v.x + 1.2, v.y - 3.8, v.z + 0.8], [v.x - 2.2, v.y + 0.3, v.z + 1.5]]] },
  a2: { env: "franka", n: 130, light: [0.35, 0.8], cam: () => [[[-1.02, -0.42, 0.62], [-0.6, 0.13, 0.42]], [[-0.86, -0.2, 0.52], [-0.58, 0.13, 0.42]]] },
  a3: { env: "franka", n: 140, light: [0.8, 1], cam: () => [[[0.5, -0.1, 1.0], [0.2, 1.3, 1.2]], [[1.35, -1.75, 1.35], [0, 0.15, 0.62]]] },
  // Chapter 2 -> 3
  b1: { env: "franka", n: 130, prep: `const {runMission}=await import("/src/robots/franka/autopilot.js"); await runMission(demo,{seed:0}); return {}`, cam: () => [[[0.98, -0.4, 0.78], [0.6, 0.14, 0.47]], [[0.84, -0.34, 0.66], [0.6, 0.14, 0.48]]] },
  b2: { env: "g1", n: 140, light: [0.25, 0.95], flicker: true, cam: () => [[[-1.2, 3.4, 4.6], [11, 0, 2.4]], [[1.8, 2.2, 3.6], [11.5, 0, 2.8]]] },
  b3: { env: "g1", n: 140, prep: `ctl.keys.KeyW=true; return {}`, cam: () => [[[4.6, -1.3, 0.75], [0.6, 0, 0.8]], [[6.6, 1.0, 1.1], [3.4, 0, 0.95]]] },
  // Ending
  c1: { env: "g1", n: 130, prep: `data.qpos[0]=1.2; data.qpos[1]=0.7; data.qpos[3]=Math.SQRT1_2; data.qpos[6]=-Math.SQRT1_2; demo.mujoco.mj_forward(demo.model,data); ctl.keys.KeyW=true; return {}`, cam: () => [[[4.0, -2.0, 1.4], [1.2, -0.4, 0.85]], [[4.2, -3.4, 1.3], [1.1, -2.6, 0.9]]] },
  c2: { env: "franka", n: 110, prep: `const {runMission}=await import("/src/robots/franka/autopilot.js"); await runMission(demo,{seed:0}); return {}`, cam: () => [[[-1.5, -1.6, 1.3], [0.2, 0.2, 0.6]], [[-0.9, -1.5, 1.15], [0.35, 0.2, 0.55]]] },
  c3: { env: "rover", n: 160, prep: `${G} ctl.keys.KeyW=true; for(let i=0;i<600;i++){ctl.beforeStep(data,.004);demo.mujoco.mj_step(demo.model,data);} const q=ctl._pose(data); return {x:q.x,y:q.y,z:q.z,c:Math.cos(q.yaw),s:Math.sin(q.yaw)}`,
    cam: (v) => [[[v.x - v.c * 2.6, v.y - v.s * 2.6, v.z + 0.7], [v.x + v.c * 3, v.y + v.s * 3, v.z + 0.6]], [[v.x - v.c * 6, v.y - v.s * 6, v.z + 3.0], [v.x + v.c * 9, v.y + v.s * 9, v.z + 1.4]]] },
  // Phone page: vertical close-ups. `track` returns [x, y, z, yaw]; camera keys are then offsets in the robot's own frame.
  p1: { env: "rover", n: 125, tall: true, prep: `ctl.keys.KeyW=true; for(let i=0;i<700;i++){ctl.beforeStep(data,.004);demo.mujoco.mj_step(demo.model,data);} return {}`, track: "(()=>{const q=demo.controller.chaseTarget(demo.data);return [q.x,q.y,q.z,q.yaw]})()",
    cam: () => [[[2.3, -1.5, 0.45], [0, 0, 0.3]], [[1.7, 1.5, 0.75], [0, 0, 0.32]]] },
  p2: { env: "franka", n: 135, tall: true, prep: `const {operator}=await import("/src/robots/franka/autopilot.js"); const op=operator(ctl,data), step=ctl.beforeStep.bind(ctl); ctl.beforeStep=(d,dt)=>{op.next();step(d,dt)}; for(let i=0;i<PRE;i++){ctl.beforeStep(data,demo.model.opt.timestep);demo.mujoco.mj_step(demo.model,data);} return {}`.replace("PRE", process.env.PRE || "700"),
    cam: () => [[[-1.42, -1.45, 1.1], [-0.36, -0.08, 0.72]], [[-1.4, -1.05, 1.0], [-0.42, -0.05, 0.68]]] },
  p3: { env: "g1", n: 135, tall: true, prep: `ctl.keys.KeyW=true; return {}`, track: "[...demo.data.qpos.slice(0,2),0,0]", cam: () => [[[2.3, -0.9, 0.7], [0, 0, 0.78]], [[1.55, 0.6, 1.25], [0, 0, 0.98]]] },
};
const [dir, name, every = "1"] = process.argv.slice(2), S = SHOTS[name], out = `${dir}/${name}`; mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
try {
  const page = await b.newPage({ viewport: S.tall ? { width: 720, height: 900 } : { width: 1280, height: 720 }, deviceScaleFactor: 1.5 });
  page.on("pageerror", (e) => console.log(name, "PAGEERROR", e.message));
  await page.addInitScript(() => { const real = performance.now.bind(performance); performance.now = () => window.__clock ?? real(); });
  await page.goto(`http://localhost:${process.env.PORT || 8080}/?skipstory=1&quality=high`);
  await page.waitForFunction(() => window.demo, null, { timeout: 25000 });
  const v = await page.evaluate(async ([env, prep, track]) => {
    await demo.loadEnv(env); document.getElementById("menu").hidden = true; demo.renderer.setAnimationLoop(null);
    const Fn = Object.getPrototypeOf(async function () {}).constructor, ctl = demo.controller, data = demo.data;
    window.__clock = performance.now(); demo.mujoco_time = window.__clock; demo.params.paused = false; demo.cameraMode = "film"; demo.bench.hold = true;
    const v = prep ? await new Fn("ctl", "data", prep)(ctl, data) : {};
    const draw = demo.pipeline.render.bind(demo.pipeline); window.__base = demo.renderer.toneMappingExposure;
    demo.pipeline.render = (dt) => { const c = window.__raw && place(window.__raw); if (c) { demo.camera.position.set(c[0][0], c[0][2], -c[0][1]); demo.camera.lookAt(c[1][0], c[1][2], -c[1][1]); demo.camera.updateMatrixWorld(); demo.renderer.toneMappingExposure = window.__base * c[2]; } draw(dt); };
    const follow = track && new Function("return " + track);
    const place = (cam) => { if (!follow) return cam; const [x, y, z, a] = follow(), c = Math.cos(a), s = Math.sin(a), f = (o) => [x + o[0] * c - o[1] * s, y + o[0] * s + o[1] * c, z + o[2]]; return [f(cam[0]), f(cam[1]), cam[2]]; };
    window.__frame = (cam, shoot) => { window.__raw = cam; window.__cam = place(cam); window.__clock += 1000 / 30; demo.render(window.__clock); return shoot ? demo.renderer.domElement.toDataURL("image/jpeg", 0.95).slice(23) : null; };
    return v;
  }, [S.env, S.prep, S.track]);
  const [A, B] = S.cam(v), mix = (p, q, t) => p.map((x, i) => x + (q[i] - x) * t), L = S.light || [1, 1];
  const at = (i) => { const t = i / (S.n - 1), e = t * t * (3 - 2 * t) * 0.6 + t * 0.4; let l = L[0] + (L[1] - L[0]) * t; if (S.flicker && t < 0.7) l *= 0.55 + 0.45 * (Math.sin(i * 1.7) * Math.sin(i * 0.61) > -0.25); return [mix(A[0], B[0], e), mix(A[1], B[1], e), l]; };
  for (let i = 0; i < 30; i++) await page.evaluate((c) => { window.__frame(c, false); }, at(0));       // let steam, dust and shadows settle
  for (let i = 0; i < S.n; i++) { const shoot = i % +every === 0, d = await page.evaluate(([c, s]) => window.__frame(c, s), [at(i), shoot]); if (shoot) writeFileSync(`${out}/${String(i).padStart(4, "0")}.jpg`, Buffer.from(d, "base64")); }
  console.log(name, "done");
} finally { await b.close(); }
