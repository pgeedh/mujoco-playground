// The loading screen: what to do, which keys to use, and how far the download is.
import { HOWTO, KBD, caps } from "./howto.js";
import { isTablet } from "./device.js";

const CSS = `${KBD}
#loader{position:fixed;inset:0;z-index:2500;background:#121517;color:#f5f3ef;font:16px/1.5 "Avenir Next",Avenir,"Segoe UI",system-ui,sans-serif;display:grid;grid-template-columns:minmax(0,5fr) minmax(0,6fr)}
#loader[hidden]{display:none}
#loader .pic{background:#1a1d20 center/cover}
#loader .side{display:flex;flex-direction:column;overflow:auto;padding:clamp(20px,4.5vw,64px)}
#loader h2{margin:0 0 20px;font-weight:700;font-size:clamp(28px,3.4vw,44px);line-height:1.08;letter-spacing:-.02em;text-wrap:balance}
#loader ol{margin:0 0 26px;padding:0;list-style:none;counter-reset:n;max-width:56ch}
#loader li{counter-increment:n;position:relative;padding:0 0 12px 38px}
#loader li::before{content:counter(n);position:absolute;left:0;top:0;width:25px;height:25px;border-radius:50%;background:var(--a);color:#14100a;font-weight:700;font-size:14px;line-height:25px;text-align:center}
#loader .keys{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px 24px;margin-bottom:28px;color:#d6d2ca}
#loader .keys div{display:flex;align-items:center;gap:8px}
#loader .bar{margin-top:auto;display:flex;align-items:center;gap:24px}
#loader .prog{flex:1;min-width:0}
#loader .step{display:flex;justify-content:space-between;gap:12px;margin-bottom:8px;font-size:14px;color:#b9b5ad;font-variant-numeric:tabular-nums}
#loader .track{height:6px;background:rgba(255,255,255,.14);border-radius:3px;overflow:hidden}
#loader .track i{display:block;height:100%;transform-origin:0 50%;transform:scaleX(0);background:var(--a);transition:transform .25s ease-out}
#loader button{min-width:158px;border:0;border-radius:8px;padding:14px 24px;font:inherit;font-weight:700;background:var(--a);color:#14100a;cursor:pointer}
#loader button:disabled{background:rgba(255,255,255,.1);color:rgba(255,255,255,.55);cursor:default}
#loader button:focus-visible{outline:3px solid #fff;outline-offset:3px}
@media (max-width:760px){#loader{grid-template-columns:1fr;grid-template-rows:22vh 1fr}#loader .bar{flex-direction:column;align-items:stretch;gap:14px}}
@media (max-height:600px){#loader h2{margin-bottom:12px;font-size:26px}#loader li{padding-bottom:6px}#loader ol,#loader .keys{margin-bottom:14px}}
`;

export class Loader {
  constructor() {
    const st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
    const el = this.el = document.createElement("div"); el.id = "loader"; el.hidden = true;
    el.innerHTML = `<div class="pic"></div><div class="side"><h2></h2><ol></ol><div class="keys"></div>
      <div class="bar"><div class="prog"><div class="step"><span class="lbl" role="status"></span><span class="pct"></span></div><div class="track"><i></i></div></div><button disabled></button></div></div>`;
    document.body.appendChild(el);
    this.q = (s) => el.querySelector(s);
    this.q("button").addEventListener("click", () => this._go && this._go());
    window.addEventListener("keydown", (e) => {
      if (el.hidden) return;
      e.stopImmediatePropagation();
      if (e.code === "Enter" || e.code === "Space") { e.preventDefault(); if (!e.repeat && this._go) this._go(); }
    }, true);
  }
  get active() { return !this.el.hidden; }

  open(env) {
    const h = HOWTO[env.id]; this._go = null;
    this.el.style.setProperty("--a", env.accent); this.el.hidden = false;
    this.q(".pic").style.backgroundImage = `url(./assets/home/${env.id}.webp)`;
    this.q("h2").textContent = env.title;
    this.q("ol").innerHTML = h.goal.map((g) => `<li>${g}</li>`).join("");
    this.q(".keys").innerHTML = isTablet ? "The robot is driven with labelled buttons on the screen." : h.keys.map(([k, t]) => `<div><span>${caps(k)}</span>${t}</div>`).join("");
    this._button("Loading", false); this.progress(0, "Connecting");
  }
  progress(f, label) { this.q(".track i").style.transform = `scaleX(${f})`; this.q(".pct").textContent = `${Math.round(f * 100)}%`; if (label) this.q(".lbl").textContent = label; }
  _button(text, on) { const b = this.q("button"); b.textContent = text; b.disabled = !on; if (on) b.focus({ preventScroll: true }); }
  _pressed() { return new Promise((res) => { this._go = () => { this._go = null; res(); }; }); }

  /** Resolves when the player presses Start. */
  async ready() { this.progress(1, "Ready"); this._button("Start mission", true); await this._pressed(); this.q("button").blur(); this.el.hidden = true; }
  /** Resolves when the player asks to try again. */
  async failed() { this.q(".lbl").textContent = "The download was interrupted. Check your connection."; this._button("Try again", true); await this._pressed(); this._button("Loading", false); }
}
