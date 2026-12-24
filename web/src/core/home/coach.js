// Hands-on tutorial on the first run of each mission: one control at a time, ticked off when the player does it.
// The mission clock is held while it runs and the mission starts fresh afterwards. H replays it.
import { HOWTO, KBD, caps } from "./howto.js";
import { isTablet } from "./device.js";

const CSS = `${KBD}
#coach{position:fixed;left:50%;top:22%;transform:translateX(-50%);z-index:1200;box-sizing:border-box;width:min(430px,calc(100vw - 24px));padding:18px 20px;border-radius:12px;background:rgba(18,21,23,.92);color:#f5f3ef;font:17px/1.45 "Avenir Next",Avenir,"Segoe UI",system-ui,sans-serif}
#coach[hidden]{display:none}
#coach .row{display:flex;align-items:center;gap:12px;min-height:46px}
#coach .row kbd{font-size:16px;padding:6px 11px}
#coach .row span:first-child{white-space:nowrap}
#coach .fill{height:5px;border-radius:3px;background:rgba(255,255,255,.14);overflow:hidden;margin:12px 0}
#coach .fill i{display:block;height:100%;background:var(--a);transform-origin:0 50%;transform:scaleX(0)}
#coach .foot{display:flex;justify-content:space-between;align-items:center;font-size:14px;color:#b9b5ad}
#coach button{border:0;background:none;color:#f5f3ef;font:inherit;text-decoration:underline;text-underline-offset:3px;cursor:pointer;padding:4px 0}
#coach.ok .row{color:var(--a)}
`;
const KEY = "mujoco-playground-tutorial";
const seen = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };

export class Coach {
  constructor() {
    const st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
    this.el = document.createElement("div"); this.el.id = "coach"; this.el.hidden = true; this.el.setAttribute("role", "status");
    this.el.innerHTML = `<div class="row"><span></span><span></span></div><div class="fill"><i></i></div><div class="foot"><span></span><button>Skip tutorial</button></div>`;
    document.body.appendChild(this.el);
    this.down = new Set();
    this.el.querySelector("button").addEventListener("click", (e) => { e.target.blur(); this.stop(true); });
    window.addEventListener("keydown", (e) => { this.down.add(e.code); });
    window.addEventListener("keyup", (e) => { this.down.delete(e.code); });
  }
  get active() { return !this.el.hidden; }
  isNew(id) { return !seen()[id]; }

  /** bench: the mission's Bench; its clock is held until the tutorial ends. */
  start(env, bench) {
    this.env = env; this.bench = bench; this.steps = HOWTO[env.id].coach; this.i = -1; bench.hold = true; this.down.clear();
    this.el.style.setProperty("--a", env.accent); this.el.hidden = false; this._next();
    this._t = performance.now(); cancelAnimationFrame(this._raf); this._raf = requestAnimationFrame(() => this._tick());
  }
  _show(cap, text, foot) {
    const [a, b] = this.el.querySelectorAll(".row span"); a.innerHTML = cap && caps(cap); a.hidden = !cap; b.textContent = text; this.el.querySelector(".foot span").textContent = foot; this._fill(0);
  }
  _fill(f) { this.el.querySelector(".fill i").style.transform = `scaleX(${f})`; }
  _next() {
    this.el.classList.remove("ok"); this.i++; this.held = 0; this.wait = 0;
    const s = this.steps[this.i]; if (!s) return this.stop(true);
    this.fresh = !s.codes.some((c) => this.down.has(c));
    this._show(isTablet ? "" : s.cap, isTablet ? s.tap : s.text, `Practice ${this.i + 1} of ${this.steps.length}, the clock is stopped`);
  }
  _tick() {
    if (!this.active) return;
    const now = performance.now(), dt = Math.min(0.1, (now - this._t) / 1000); this._t = now;
    const s = this.steps[this.i], on = s.codes.some((c) => this.down.has(c));
    if (!on) this.fresh = true;
    if (this.wait) { if (now > this.wait) this._next(); }
    else if (on && this.fresh) { this.held += dt; this._fill(Math.min(1, this.held / (s.hold || 0.01))); if (this.held >= (s.hold || 0)) { this.el.classList.add("ok"); this.wait = now + 550; } }
    this._raf = requestAnimationFrame(() => this._tick());
  }
  /** Ends the tutorial; with `begin` the mission restarts from its starting state with a fresh clock. */
  stop(begin) {
    if (!this.active) return;
    this.el.hidden = true; cancelAnimationFrame(this._raf); this.bench.hold = false;
    if (!begin) return;
    const all = seen(); all[this.env.id] = 1; try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* storage blocked */ }
    this.bench.reset(this.bench.seed); this.bench.say(HOWTO[this.env.id].go);
  }
}
