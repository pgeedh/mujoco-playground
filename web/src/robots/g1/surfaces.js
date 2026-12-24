// Materials, canvas-drawn signage and the epoxy floor shader of the reactor hall.
import * as THREE from "three";

const TEX = "./assets/textures/g1/";
const loader = new THREE.TextureLoader();
async function tex(file, size, srgb = false) {
  const t = await loader.loadAsync(TEX + file); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.repeat.setScalar(1 / size);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** All hall materials. UVs are in metres, so `size` is the real-world tile size of each texture. */
export async function loadMaterials() {
  const set = async (n, size, diff = true) => { const [map, normalMap, arm] = await Promise.all([diff ? tex(n + "_diff.jpg", size, true) : null, tex(n + "_nor.jpg", size), tex(n + "_arm.jpg", size)]); return { map, normalMap, arm }; };
  const [wall, shield, sheet, paint, tread, floor] = await Promise.all([set("wall", 3), set("shield", 2.6), set("sheet", 1.6, false), set("paint", 1.7), set("tread", 0.8, false), set("floor", 2.4)]);
  const S = (p) => new THREE.MeshStandardMaterial(p);
  const from = (t, p, n = 1) => S({ ...(t.map ? { map: t.map } : {}), normalMap: t.normalMap, normalScale: new THREE.Vector2(n, n), roughnessMap: t.arm, aoMap: t.arm, ...p });
  const enamel = (color, rough = 0.95) => from(paint, { color, roughness: rough, metalness: 0.05 }, 0.8);
  return {
    floorTex: floor,
    wall: from(wall, { color: new THREE.Color(1.0, 1.06, 1.12), roughness: 1 }, 1.2), dado: from(wall, { color: new THREE.Color(0.3, 0.46, 0.5), roughness: 0.62 }, 0.8), shield: from(shield, { color: new THREE.Color(0.86, 0.86, 0.85), roughness: 1 }, 1.4), concrete: from(shield, { color: new THREE.Color(0.8, 0.81, 0.82), roughness: 1 }, 1.1),
    sheet: from(sheet, { color: 0x8d969b, roughness: 0.9, metalness: 0.35 }, 1), roof: from(sheet, { color: 0x4c5358, roughness: 1, metalness: 0.2 }, 1),
    tread: from(tread, { color: 0x7b8083, roughness: 0.75, metalness: 0.85 }, 1),
    clad: from(paint, { color: 0xc3c8cb, roughness: 0.62, metalness: 0.92 }, 0.6), stainless: from(paint, { color: 0xd0d2d2, roughness: 0.42, metalness: 1 }, 0.4), galv: from(paint, { color: 0x9aa0a4, roughness: 0.85, metalness: 0.85 }, 0.7),
    structural: enamel(0x56666c), grey: enamel(0x9aa3a6, 0.8), dark: enamel(0x2c3236), white: enamel(0xd9dbd6, 0.75), red: enamel(0x9c2a20, 0.8), blue: enamel(0x24507e, 0.8), green: enamel(0x2f6b4c, 0.8), yellow: enamel(0xd79a12, 0.8), cabinet: enamel(0xa9b3ad, 0.7),
    rubber: S({ color: 0x141414, roughness: 0.9 }), black: S({ color: 0x0c0d0e, roughness: 0.45 }), cable: S({ color: 0x17181a, roughness: 0.65 }), orange: S({ color: 0xe8480c, roughness: 0.55 }), reflective: S({ color: 0xe9ecef, roughness: 0.35, metalness: 0.1 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x9fb6bd, roughness: 0.05, transparent: true, opacity: 0.22, depthWrite: false }),
    lamp: S({ color: 0xffffff, emissive: 0xdfeaff, emissiveIntensity: 14 }), warm: S({ color: 0x221a10, emissive: 0xffc98a, emissiveIntensity: 1.6 }), ledG: S({ color: 0, emissive: 0x35ff7a, emissiveIntensity: 4 }), ledA: S({ color: 0, emissive: 0xff9a1f, emissiveIntensity: 4 }), beacon: S({ color: 0x5a0503, emissive: 0xff1a08, emissiveIntensity: 4, roughness: 0.2 }),
  };
}

function canvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")]; }
export function trefoil(g, x, y, R, color) {
  g.fillStyle = color; g.beginPath(); g.arc(x, y, R * 0.2, 0, 7); g.fill();
  for (let k = 0; k < 3; k++) { const a = -Math.PI / 2 + (k * 2 * Math.PI) / 3 + Math.PI / 3; g.beginPath(); g.arc(x, y, R, a - Math.PI / 6, a + Math.PI / 6); g.arc(x, y, R * 0.3, a + Math.PI / 6, a - Math.PI / 6, true); g.closePath(); g.fill(); }
}
const wear = (g, w, h, n, s = 2) => { g.save(); g.globalCompositeOperation = "destination-out"; for (let i = 0; i < n; i++) { g.globalAlpha = 0.15 + Math.random() * 0.6; g.fillRect(Math.random() * w, Math.random() * h, Math.random() * s * 3, Math.random() * s); } g.restore(); };
const stripes = (g, x, y, w, h, s) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = "#e0a512"; g.fillRect(x, y, w, h); g.fillStyle = "#141414"; for (let i = -h; i < w + h; i += s * 2) { g.beginPath(); g.moveTo(x + i, y + h); g.lineTo(x + i + s, y + h); g.lineTo(x + i + s + h, y); g.lineTo(x + i + h, y); g.fill(); } g.restore(); };

/** Sign atlas: 8 x 8 cells of 256 px. `cell(name)` gives [u0, v0, u1, v1]. */
export function signAtlas() {
  const N = 8, P = 256, [c, g] = canvas(N * P, N * P), at = {}; let i = 0;
  const cell = (name, w, draw) => { if ((i % N) + w > N) i += N - (i % N); const x = (i % N) * P, y = Math.floor(i / N) * P; g.save(); g.beginPath(); g.rect(x, y, w * P, P); g.clip(); g.translate(x, y); draw(w * P, P); g.restore(); at[name] = [x / (N * P), 1 - (y + P) / (N * P), (x + w * P) / (N * P), 1 - y / (N * P)]; i += w; };
  const text = (s, x, y, size, col = "#111", font = "bold") => { g.fillStyle = col; g.font = `${font} ${size}px "Arial Narrow", Arial, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(s, x, y); };
  cell("trefoil", 1, (w, h) => { g.fillStyle = "#e9b10f"; g.fillRect(0, 0, w, h); g.strokeStyle = "#111"; g.lineWidth = 8; g.strokeRect(10, 10, w - 20, h - 20); trefoil(g, w / 2, h / 2 + 6, 92, "#161313"); });
  const plate = (name, head, hc, l1, l2, tref) => cell(name, 2, (w, h) => { g.fillStyle = "#e8e8e2"; g.fillRect(0, 0, w, h); g.fillStyle = hc; g.fillRect(8, 8, w - 16, 76); text(head, w / 2, 48, 62, hc === "#e9b10f" ? "#111" : "#fff"); if (tref) trefoil(g, 88, 170, 62, "#8a1460"); text(l1, tref ? w / 2 + 70 : w / 2, 138, 46); text(l2, tref ? w / 2 + 70 : w / 2, 198, 46); });
  plate("radiation", "CAUTION", "#e9b10f", "HIGH RADIATION", "AREA", true); plate("contam", "DANGER", "#b3170f", "AIRBORNE", "CONTAMINATION", true); plate("voltage", "DANGER", "#b3170f", "HIGH VOLTAGE", "6.6 kV", false); plate("hot", "WARNING", "#e06a10", "HOT SURFACE", "320 \u00b0C", false);
  const tag = (name, s, bg, fg = "#fff", size = 92) => cell(name, 2, (w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = fg; g.lineWidth = 5; g.strokeRect(14, 14, w - 28, h - 28); text(s, w / 2, h / 2 + 4, size, fg); });
  tag("sga", "SG-A", "#17324f"); tag("sgb", "SG-B", "#17324f"); tag("prz", "PRZ-01", "#5a1713"); tag("rcpa", "RCP-A", "#1b4a33"); tag("rcpb", "RCP-B", "#1b4a33"); tag("v17", "V-17", "#e8e8e2", "#111"); tag("tg3", "TG-3  1 150 MWe", "#1d2326", "#fff", 56); tag("shield", "SHIELD WALL 02", "#e8e8e2", "#111", 60);
  tag("hotleg", "HOT LEG \u25B6", "#8d231b", "#fff", 72); tag("coldleg", "COLD LEG \u25B6", "#1c4a7a", "#fff", 72); tag("steam", "MAIN STEAM \u25B6", "#c9930f", "#111", 62); tag("feed", "FEEDWATER \u25B6", "#23704a", "#fff", 62);
  cell("unit3", 4, (w, h) => text("UNIT 3", w / 2, h / 2 + 8, 250, "#e4e6e2")); cell("hall", 4, (w, h) => { text("REACTOR HALL", w / 2, h / 2 + 6, 150, "#e4e6e2"); });
  cell("exit", 2, (w, h) => { g.fillStyle = "#063"; g.fillRect(0, 0, w, h); text("EXIT", w / 2, h / 2 + 6, 170, "#d9ffe6"); });
  cell("stripes", 4, (w, h) => stripes(g, 0, 0, w, h, 64)); cell("gauge", 1, (w, h) => { g.fillStyle = "#f1f1ec"; g.beginPath(); g.arc(w / 2, h / 2, 124, 0, 7); g.fill(); g.strokeStyle = "#111"; for (let k = 0; k <= 20; k++) { const a = 2.36 + (k / 20) * 4.71; g.lineWidth = k % 5 ? 3 : 7; g.beginPath(); g.moveTo(w / 2 + Math.cos(a) * 112, h / 2 + Math.sin(a) * 112); g.lineTo(w / 2 + Math.cos(a) * (k % 5 ? 98 : 88), h / 2 + Math.sin(a) * (k % 5 ? 98 : 88)); g.stroke(); } g.strokeStyle = "#b3170f"; g.lineWidth = 9; g.beginPath(); g.arc(w / 2, h / 2, 104, 0.1, 0.78); g.stroke(); text("bar", w / 2, 176, 34); g.strokeStyle = "#111"; g.lineWidth = 8; g.beginPath(); g.moveTo(w / 2, h / 2); g.lineTo(w / 2 + 66, h / 2 - 58); g.stroke(); g.fillStyle = "#111"; g.beginPath(); g.arc(w / 2, h / 2, 12, 0, 7); g.fill(); });
  cell("panel", 2, (w, h) => { g.fillStyle = "#8e9893"; g.fillRect(0, 0, w, h); for (let r = 0; r < 3; r++) for (let k = 0; k < 9; k++) { const x = 40 + k * 54, y = 60 + r * 68; g.fillStyle = "#20262a"; g.beginPath(); g.arc(x, y, 17, 0, 7); g.fill(); g.fillStyle = ["#1fae52", "#d8322a", "#e1a31a", "#dfe5e6"][(r * 5 + k * 3) % 4]; g.beginPath(); g.arc(x, y, 11, 0, 7); g.fill(); g.fillStyle = "#e9ece8"; g.fillRect(x - 18, y + 22, 36, 9); } });
  wear(g, N * P, N * P, 5000);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return { cell: (n) => at[n], material: new THREE.MeshStandardMaterial({ map: t, transparent: false, alphaTest: 0.35, roughness: 0.55, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }) };
}

/** Painted floor markings for the whole hall, drawn from the mission layout (alpha = paint coverage). */
export function floorPaint(cfg) {
  const [x0, x1, y0, y1] = cfg.bounds, k = 128, W = (x1 - x0) * k, H = (y1 - y0) * k, [c, g] = canvas(W, H);
  const X = (x) => (x - x0) * k, Y = (y) => (y1 - y) * k;
  // hatched keep-clear zones, then everything inside them is hidden under the equipment
  const ring = (x, y, r, w) => { g.save(); g.beginPath(); g.arc(X(x), Y(y), (r + w) * k, 0, 7); g.arc(X(x), Y(y), r * k, 0, 7, true); g.clip(); stripes(g, X(x) - (r + w) * k, Y(y) - (r + w) * k, 2 * (r + w) * k, 2 * (r + w) * k, 22); g.restore(); };
  ring(cfg.reactor[0], cfg.reactor[1], 3.4, 0.22); for (const s of cfg.steam_generators) ring(s[0], s[1], 1.3, 0.2); ring(...cfg.pressurizer, 0.95, 0.18); for (const p of cfg.pumps) ring(p[0], p[1], 0.7, 0.14);
  stripes(g, X(17.6), Y(4.1), 0.18 * k, 11.2 * k, 22);
  for (const [a, b, d, e] of cfg.shields) { g.strokeStyle = "#d9a014"; g.lineWidth = 9; g.strokeRect(X(a - 0.2), Y(e + 0.2), (b - a + 0.4) * k, (e - d + 0.4) * k); }
  // walkway: worn grey-green lane with yellow borders, following the aisles
  const lane = [[-2.6, 0], [7.2, 0], [7.2, -2.6], [8.9, -5.3], [12.2, -5.3], [13.6, -3.75], [16.5, -3.4], [16.5, 1.2], [15.0, 2.9], [13.4, 4.4], [10.6, 5.2], [8.3, 4.6], [6.6, 2.9], [7.2, 0]];
  const stroke = (w, col, a = 1) => { g.globalAlpha = a; g.strokeStyle = col; g.lineWidth = w * k; g.lineJoin = "round"; g.beginPath(); lane.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.stroke(); g.beginPath(); g.moveTo(X(1.0), Y(0)); g.lineTo(X(1.0), Y(-3.6)); g.stroke(); g.globalAlpha = 1; };
  stroke(1.5, "#d9a014"); stroke(1.34, "#54716a");
  g.save(); g.fillStyle = "#e4e6de"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = `bold ${0.34 * k}px "Arial Narrow", Arial`;
  const txt = (s, x, y, a = 0) => { g.save(); g.translate(X(x), Y(y)); g.rotate(a); g.fillText(s, 0, 0); g.restore(); };
  txt("CONTROLLED AREA", 2.9, 0.3); txt("DOSIMETRY REQUIRED", 2.9, -0.15); txt("\u25B6", 5.6, 0); txt("KEEP CLEAR", 16.5, -1.2, Math.PI / 2); g.restore();
  // report pad
  const [tx, ty] = [cfg.terminal[0], cfg.terminal[1] + 1.25];
  g.fillStyle = "#1f8f57"; g.beginPath(); g.arc(X(tx), Y(ty), 0.72 * k, 0, 7); g.fill(); g.strokeStyle = "#e4e6de"; g.lineWidth = 9; g.beginPath(); g.arc(X(tx), Y(ty), 0.62 * k, 0, 7); g.stroke(); g.fillStyle = "#e4e6de"; g.font = `bold ${0.26 * k}px "Arial Narrow", Arial`; g.textAlign = "center"; g.fillText("REPORT", X(tx), Y(ty) + 0.09 * k);
  // wear: scuffs along the lane, chips everywhere
  g.save(); g.globalCompositeOperation = "destination-out"; g.lineCap = "round";
  for (let i = 0; i < 900; i++) { const x = Math.random() * W, y = Math.random() * H, a = Math.random() * 6.3, l = 10 + Math.random() * 90; g.globalAlpha = 0.08 + Math.random() * 0.3; g.lineWidth = 1 + Math.random() * 5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  g.restore(); wear(g, W, H, 9000, 3);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t;
}

/** Epoxy-coated concrete with paint, worn patches, condensate puddles and (when `mirror` is set) a true planar reflection. */
export function floorMaterial(tx, cfg) {
  const m = new THREE.MeshStandardMaterial({ map: tx.map, normalMap: tx.normalMap, roughnessMap: tx.arm, color: 0xa3aaa8, roughness: 1 });
  const [x0, x1, y0, y1] = cfg.bounds;
  const u = m.userData.uniforms = { tPaint: { value: floorPaint(cfg) }, uB: { value: new THREE.Vector4(x0, y0, x1 - x0, y1 - y0) }, uWet: { value: cfg.wet.map((w) => new THREE.Vector3(w[0], -w[1], w[2])) }, tMirror: { value: null }, uMirrorM: { value: new THREE.Matrix4() }, uMirror: { value: 0 }, uTime: { value: 0 } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vW; varying vec4 vM; uniform mat4 uMirrorM;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvec4 wp0=modelMatrix*vec4(position,1.); vW=wp0.xyz; vM=uMirrorM*wp0;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
      varying vec3 vW; varying vec4 vM; uniform sampler2D tPaint, tMirror; uniform vec4 uB; uniform vec3 uWet[${cfg.wet.length}]; uniform float uMirror, uTime;
      float fh(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float fn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(fh(i),fh(i+vec2(1,0)),f.x),mix(fh(i+vec2(0,1)),fh(i+vec2(1,1)),f.x),f.y); }
      float fbm(vec2 p){ return fn(p)*.5+fn(p*2.1+7.)*.25+fn(p*4.3+3.)*.15+fn(p*9.1)*.1; }
      float gWet, gPaint;`)
      .replace("#include <map_fragment>", `
        float big=fbm(vW.xz*.35), mid=fbm(vW.xz*1.7+20.); gWet=smoothstep(.60,.70,fbm(vW.xz*.55+4.))*.75;
        for(int i=0;i<${cfg.wet.length};i++){ float d=length(vW.xz-uWet[i].xy)/uWet[i].z; gWet=max(gWet,1.-smoothstep(.75,1.0,d+(mid-.5)*.9)); }
        vec3 base=mix(texture2D(map,vMapUv).rgb,texture2D(map,vMapUv*.37+.3).rgb,.45); base*=mix(.72,1.18,big);
        vec4 paint=texture2D(tPaint,vec2((vW.x-uB.x)/uB.z,(-vW.z-uB.y)/uB.w)); gPaint=paint.a*smoothstep(.22,.42,mid+.12);
        diffuseColor.rgb*=base; diffuseColor.rgb=mix(diffuseColor.rgb,paint.rgb*mix(.55,1.,mid)*mix(vec3(1.),base*1.6,.5),gPaint*.92);
        diffuseColor.rgb*=1.-.5*gWet; diffuseColor.rgb*=1.-.35*smoothstep(.5,.75,fbm(vW.xz*.9+50.));`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(.34,.72,mid*.6+big*.5); roughnessFactor=mix(roughnessFactor,.42,gPaint*.6); roughnessFactor=mix(roughnessFactor,.045,gWet);")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal=normalize(mix(normal,nonPerturbedNormal,mix(.35,.97,gWet)));")
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
        if(uMirror>.5){ vec3 vd=normalize(cameraPosition-vW); float fr=.035+.965*pow(1.-clamp(vd.y,0.,1.),5.); vec2 q=vM.xy/vM.w*.5+.5; vec2 nn=(normal-nonPerturbedNormal).xy;
          float rr=roughnessFactor, l=mix(0.,5.2,smoothstep(.03,.6,rr)); float sp=rr*.035; vec2 o=nn*.05; vec3 r=vec3(0.);
          r+=textureLod(tMirror,q+o+vec2(sp,sp*.6),l).rgb+textureLod(tMirror,q+o+vec2(-sp,sp*.9),l).rgb+textureLod(tMirror,q+o+vec2(sp*.5,-sp),l).rgb+textureLod(tMirror,q+o-vec2(sp*.6,sp*.4),l).rgb;
          reflectedLight.indirectSpecular=r*.25*fr*(1.-rr*.75); }`);
  };
  return m;
}
