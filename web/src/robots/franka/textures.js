// Canvas-drawn surfaces for the lab: signage, labels, floor and metal detail, live instrument screens.
import * as THREE from "three";
import { makeRng } from "../../core/bench.js";

export function canvasTexture(w, h, draw, { srgb = true, repeat = null } = {}) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d"); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

/** The biohazard trefoil with its standard proportions (Baldwin & Runkle 1967; OSHA 1910.145), `s` = overall height. */
export function trefoil(g, cx, cy, s, color = "#111") {
  const n = Math.ceil(s * 1.3), c = document.createElement("canvas"); c.width = c.height = n; const k = c.getContext("2d"), u = s / 52;
  const disc = (x, y, r) => { k.beginPath(); k.arc(x, y, r * u, 0, 7); k.fill(); };
  const dirs = [-90, 30, 150].map((d) => (d * Math.PI) / 180), at = (a, d) => [n / 2 + Math.cos(a) * d * u, n / 2 + Math.sin(a) * d * u + 3 * u];
  k.fillStyle = color; for (const a of dirs) disc(...at(a, 11), 15);
  k.globalCompositeOperation = "destination-out";
  for (const a of dirs) disc(...at(a, 15), 10.5);
  disc(...at(0, 0), 3);
  for (const a of dirs) { k.save(); k.translate(...at(a, 0)); k.rotate(a); k.fillRect(0, -0.5 * u, 6 * u, u); k.fillRect(22 * u, -2 * u, 8 * u, 4 * u); k.restore(); }
  k.globalCompositeOperation = "source-over";
  k.save(); k.beginPath(); for (const a of dirs) { const [x, y] = at(a, 15); k.moveTo(x + 9.5 * u, y); k.arc(x, y, 9.5 * u, 0, 7); } k.clip();
  k.strokeStyle = color; k.lineWidth = 3.5 * u; k.beginPath(); k.arc(...at(0, 0), 10.75 * u, 0, 7); k.stroke(); k.restore();
  g.drawImage(c, cx - n / 2, cy - n / 2);
}

const F = "Helvetica, Arial, sans-serif";
export const biohazardSign = () => canvasTexture(768, 1024, (g, w, h) => {
  g.fillStyle = "#f4f4f2"; g.fillRect(0, 0, w, h); g.fillStyle = "#e8620c"; g.fillRect(24, 24, w - 48, h - 48);
  g.fillStyle = "#111"; g.fillRect(24, 24, w - 48, 130); g.fillStyle = "#f7f2ea"; g.font = `bold 96px ${F}`; g.textAlign = "center"; g.fillText("BIOHAZARD", w / 2, 124);
  trefoil(g, w / 2, 440, 500); g.fillStyle = "#111"; g.font = `bold 62px ${F}`; g.fillText("BIOSAFETY LEVEL 4", w / 2, 790);
  g.font = `34px ${F}`; g.fillText("Positive-pressure suit required", w / 2, 850); g.fillText("Authorised robotic access only", w / 2, 900); g.font = `26px ${F}`; g.fillText("Suite 4-C   ·   Agent: NX-7", w / 2, 956);
});
export const trefoilDecal = (bg = null, fg = "#111") => canvasTexture(512, 512, (g) => { if (bg) { g.fillStyle = bg; g.fillRect(0, 0, 512, 512); } trefoil(g, 256, 256, 400, fg); });
export const caseLabel = () => canvasTexture(1024, 420, (g, w, h) => {
  g.fillStyle = "#f3efe6"; g.fillRect(0, 0, w, h); g.strokeStyle = "#111"; g.lineWidth = 10; g.strokeRect(12, 12, w - 24, h - 24); trefoil(g, 200, 215, 290);
  g.fillStyle = "#111"; g.font = `bold 74px ${F}`; g.fillText("INFECTIOUS", 400, 120); g.fillText("SUBSTANCE", 400, 200); g.font = `38px ${F}`; g.fillText("UN 2814   CATEGORY A   6.2", 400, 270); g.fillText("Do not open outside BSL-4", 400, 330);
});
export const textDecal = (text, { w = 512, h = 128, bg = null, fg = "#fff", size = 72 } = {}) => canvasTexture(w, h, (g) => { if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); } g.fillStyle = fg; g.font = `bold ${size}px ${F}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, w / 2, h / 2); });
export const tubeLabel = (i) => canvasTexture(512, 256, (g, w, h) => {
  const r = makeRng(i * 77 + 5); g.fillStyle = "#fbfbf8"; g.fillRect(0, 0, w, h); g.fillStyle = "#e8620c"; g.fillRect(0, 0, 96, h); trefoil(g, 48, 70, 78);
  g.fillStyle = "#111"; g.font = `bold 48px ${F}`; g.fillText(`NX-7 / ${"ABCD"[i]}${String(17 + i * 6)}`, 114, 62); g.font = `26px ${F}`; g.fillText("isolate, passage 3   25 mL", 114, 104); g.fillText("2026-12-21   -80 °C", 114, 138);
  for (let x = 114; x < 488;) { const b = 2 + Math.floor(r() * 3) * 2; g.fillRect(x, 160, b, 76); x += b + 2 + Math.floor(r() * 3) * 2; }
});
export const wipesLabel = () => canvasTexture(1024, 512, (g, w, h) => { g.fillStyle = "#f7f8f8"; g.fillRect(0, 0, w, h); g.fillStyle = "#0a6ea8"; g.fillRect(0, 60, w, 190); g.fillStyle = "#3fae49"; g.fillRect(0, 250, w, 24);
  for (const x of [256, 768]) { g.textAlign = "center"; g.fillStyle = "#fff"; g.font = `bold 84px ${F}`; g.fillText("STERI-WIPE", x, 170); g.font = `34px ${F}`; g.fillText("70% isopropyl alcohol", x, 225); g.fillStyle = "#223"; g.fillText("Surface disinfectant", x, 330); g.fillText("160 wipes", x, 380); } });
export const bottleLabel = (title, sub, color = "#2e64b0") => canvasTexture(512, 256, (g, w, h) => { g.fillStyle = "#fafaf7"; g.fillRect(0, 0, w, h); g.fillStyle = color; g.fillRect(0, 0, w, 34); g.fillStyle = "#1b1b1b"; g.textAlign = "center"; g.font = `bold 60px ${F}`; g.fillText(title, w / 2, 110); g.font = `30px ${F}`; g.fillText(sub, w / 2, 160); g.fillText("sterile · 500 mL", w / 2, 205); });

export const hazardTape = (n) => canvasTexture(128, 128, (g) => { g.fillStyle = "#e9b50b"; g.fillRect(0, 0, 128, 128); g.fillStyle = "#151515"; for (const o of [-128, 0, 128]) { g.beginPath(); g.moveTo(o, 128); g.lineTo(o + 64, 128); g.lineTo(o + 192, 0); g.lineTo(o + 128, 0); g.fill(); } }, { repeat: [n, 1] });

const noise = (g, w, h, seed, base, amp) => { const r = makeRng(seed), d = g.createImageData(w, h); for (let i = 0; i < w * h; i++) { const v = base + (r() - 0.5) * amp; d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v; d.data[i * 4 + 3] = 255; } g.putImageData(d, 0, 0); };
/** Poured epoxy with quartz flecks: colour and matching roughness. */
export function epoxy(repeat) {
  const color = canvasTexture(1024, 1024, (g, w, h) => { g.fillStyle = "#98a5a8"; g.fillRect(0, 0, w, h); const r = makeRng(3), pal = ["#838f92", "#abb5b7", "#8f9b9e", "#c0c8c9", "#747f83"];
    for (let i = 0; i < 26000; i++) { g.fillStyle = pal[Math.floor(r() * 5)]; g.globalAlpha = 0.2 + r() * 0.35; const s = 1 + r() * 2.6; g.fillRect(r() * w, r() * h, s, s); } g.globalAlpha = 1; }, { repeat });
  const rough = canvasTexture(512, 512, (g, w, h) => { noise(g, w, h, 9, 88, 26); const r = makeRng(21); for (let i = 0; i < 90; i++) { const x = r() * w, y = r() * h, q = 30 + r() * 90, a = g.createRadialGradient(x, y, 0, x, y, q), v = r() < 0.5 ? 150 : 50; a.addColorStop(0, `rgba(${v},${v},${v},.18)`); a.addColorStop(1, `rgba(${v},${v},${v},0)`); g.fillStyle = a; g.fillRect(0, 0, w, h); } }, { srgb: false, repeat });
  return { map: color, roughnessMap: rough };
}
/** Directional brushing for stainless steel (roughness variation along the grain) with faint scratches and wipe marks. */
export const brushed = (repeat, seed = 4) => canvasTexture(512, 512, (g, w, h) => {
  const r = makeRng(seed); g.fillStyle = "#8c8c8c"; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) { const v = 95 + r() * 95; g.fillStyle = `rgba(${v},${v},${v},.35)`; g.fillRect(r() * w - 60, r() * h, 60 + r() * 420, 1); }
  for (let i = 0; i < 24; i++) { g.strokeStyle = `rgba(205,205,205,${0.05 + r() * 0.12})`; g.lineWidth = 0.7; g.beginPath(); const x = r() * w, y = r() * h; g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 240, y + (r() - 0.5) * 60); g.stroke(); }
}, { srgb: false, repeat });
export const perforated = (repeat) => canvasTexture(64, 64, (g) => { g.fillStyle = "#fff"; g.fillRect(0, 0, 64, 64); g.fillStyle = "#3a3d40"; for (const [x, y] of [[16, 16], [48, 48]]) { g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); } }, { repeat });

/** A canvas redrawn a few times per second (instrument screens). draw(g, w, h, t) */
export class Screen {
  constructor(w, h, draw, hz = 5) { this.tex = canvasTexture(w, h, () => {}); this.g = this.tex.image.getContext("2d"); this.w = w; this.h = h; this.draw = draw; this.period = 1 / hz; this.t = 1e9; }
  update(dt, state) { this.t += dt; if (this.t < this.period) return; this.t = 0; this.draw(this.g, this.w, this.h, state); this.tex.needsUpdate = true; }
}
