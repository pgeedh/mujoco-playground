// Plays a story film full screen with captions. Always resolves: at the end, when skipped, or if the video cannot play.
import { FILMS } from "./chapters.js";

const CSS = `
#film{position:fixed;inset:0;z-index:2600;background:#000;color:#fff;font:600 clamp(18px,2.3vw,30px)/1.35 "Avenir Next",Avenir,"Segoe UI",system-ui,sans-serif}
#film[hidden]{display:none}
#film video{width:100%;height:100%;object-fit:cover;display:block}
#film p{position:absolute;left:0;right:0;bottom:11vh;margin:0 auto;padding:0 24px;max-width:30em;text-align:center;text-wrap:balance;text-shadow:0 1px 3px rgba(0,0,0,.9),0 0 26px rgba(0,0,0,.75);opacity:0;transition:opacity .45s}
#film p.on{opacity:1}
#film button{position:absolute;right:20px;top:20px;border:0;border-radius:8px;padding:9px 16px;background:rgba(0,0,0,.6);color:#fff;font:600 15px "Avenir Next",Avenir,"Segoe UI",system-ui,sans-serif;cursor:pointer}
#film button:focus-visible{outline:3px solid #fff;outline-offset:2px}
`;
const src = (name) => `./assets/story/${name}.mp4`;

export class Film {
  constructor() {
    const st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
    const el = this.el = document.createElement("div"); el.id = "film"; el.hidden = true;
    el.innerHTML = `<video muted playsinline preload="auto"></video><p role="status"></p><button>Skip (Esc)</button>`;
    document.body.appendChild(el);
    this.video = el.querySelector("video"); this.p = el.querySelector("p");
    el.querySelector("button").addEventListener("click", () => this._end());
    for (const e of ["ended", "error"]) this.video.addEventListener(e, () => this._end());
    this.video.addEventListener("timeupdate", () => this._caption());
    window.addEventListener("keydown", (e) => { if (!this.active) return; e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat && ["Escape", "Space", "Enter"].includes(e.code)) this._end(); }, true);
  }
  get active() { return !this.el.hidden; }
  /** Start downloading early, while the result card is on screen. */
  preload(name) { if (this.name !== name) { this.name = name; this.video.src = src(name); } }
  play(name) {
    this.preload(name); this.el.hidden = false; this.p.className = ""; this._text = null;
    return new Promise((res) => {
      this._done = res; this.video.currentTime = 0;
      this.video.play().catch(() => this._end());
      this._stall = setTimeout(() => { if (this.video.currentTime === 0) this._end(); }, 8000);     // very slow connection: get on with the game
    });
  }
  _caption() {
    const t = this.video.currentTime, list = FILMS[this.name] || [], i = list.findLastIndex(([at]) => t >= at), next = list[i + 1];
    const show = i >= 0 && !(next && t > next[0] - 0.5) && t < this.video.duration - 0.4;
    if (show && this._text !== i) { this._text = i; this.p.textContent = list[i][1]; }
    this.p.classList.toggle("on", show);
  }
  _end() {
    if (!this._done) return;
    clearTimeout(this._stall); this.video.pause(); this.el.hidden = true;
    const r = this._done; this._done = null; r();
  }
}
