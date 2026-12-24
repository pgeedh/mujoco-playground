// Shown when a mission ends, whatever the outcome: result, what to play next, and an invitation to the community.
import { CHAPTERS } from "./chapters.js";
import { SUBSTACK, TADASHI } from "./links.js";
import { saveScore } from "./scores.js";

const CSS = `
#endcard{position:fixed;inset:0;z-index:1500;display:grid;place-items:center;padding:16px;overflow:auto;background:rgba(9,10,12,.62);color:#f5f3ef;font:16px/1.5 "Avenir Next",Avenir,"Segoe UI",system-ui,sans-serif;animation:ecIn .35s ease-out}
#endcard[hidden]{display:none}
@keyframes ecIn{from{opacity:0}}
#endcard .box{width:min(760px,100%);display:grid;grid-template-columns:5fr 7fr;background:#15181b;border-radius:14px;overflow:hidden;box-shadow:0 24px 80px rgba(0,0,0,.5)}
#endcard .res{padding:28px;background:#1d2125;display:flex;flex-direction:column}
#endcard .out{font-weight:600;color:var(--a)}
#endcard .num{font-weight:700;font-size:84px;line-height:1;letter-spacing:-.04em;font-variant-numeric:tabular-nums;margin:6px 0 2px}
#endcard .num small{font-size:20px;letter-spacing:0;font-weight:500;color:#a9a59d}
#endcard .sub{margin:0 0 24px;color:#b9b5ad;font-size:14px}
#endcard .beat{margin:0 0 20px;font-weight:600}
#endcard .done{margin:6px 0 12px;font-weight:700;font-size:32px;line-height:1.12;letter-spacing:-.015em}
#endcard button.cont{background:var(--a);border-color:var(--a);color:#14100a}
#endcard .play{margin-top:auto;display:flex;flex-direction:column;gap:8px}
#endcard .inv{padding:28px}
#endcard h2{margin:0 0 8px;font-weight:700;font-size:28px;line-height:1.12;letter-spacing:-.015em;text-wrap:balance}
#endcard .inv p{margin:0 0 18px;color:#cfcac2;max-width:42ch}
#endcard a,#endcard button{display:block;box-sizing:border-box;width:100%;font:inherit;text-align:left;border-radius:9px;padding:12px 14px;cursor:pointer;text-decoration:none;color:inherit;border:1px solid rgba(255,255,255,.2);background:none}
#endcard a+a{margin-top:10px}
#endcard a b,#endcard a span{display:block}#endcard a span{font-size:14px;opacity:.8}
#endcard a.tad{display:flex;align-items:center;gap:14px}#endcard a.tad img{flex:none;object-fit:contain}#endcard a.tad .tx{font-size:inherit;opacity:1}
#endcard a.main{background:#f5f3ef;color:#15181b;border-color:#f5f3ef}
#endcard button{text-align:center;font-weight:600;padding:10px}
#endcard a:hover,#endcard button:hover{border-color:#fff;filter:brightness(1.08)}
#endcard :focus-visible{outline:3px solid var(--a);outline-offset:2px}
@media (max-width:640px){#endcard{place-items:start center}#endcard .box{grid-template-columns:1fr}#endcard .res,#endcard .inv{padding:20px}#endcard .num{font-size:60px}#endcard .sub{margin-bottom:14px}#endcard .play{flex-flow:row wrap}#endcard .play button{flex:1}#endcard .play .cont{flex-basis:100%}}
@media (prefers-reduced-motion:reduce){#endcard{animation:none}}
`;

const INVITE = (title = "Enjoyed the game? I’d love to have you in the community.") => `<div class="inv"><h2>${title}</h2>
          <p>I’m Pruthvi. I build robots, write about them every week, and made this playground so more people can try one.</p>
          <a class="main" href="${SUBSTACK("endcard")}" target="_blank" rel="noopener"><b>Subscribe to Physical I/O</b><span>My weekly newsletter on robotics and physical AI</span></a>
          <a class="tad" href="${TADASHI("endcard")}" target="_blank" rel="noopener"><img src="./assets/home/tadashi.webp" alt="" width="40" height="40"><span class="tx"><b>Sign up for Tadashi</b><span>My research assistant for finding robotics papers worth reading</span></span></a></div>`;

export class EndCard {
  constructor({ onRetry, onNext, onMenu }) {
    const st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
    this.el = document.createElement("div"); this.el.id = "endcard"; this.el.hidden = true; this.el.setAttribute("role", "dialog"); this.el.setAttribute("aria-label", "Mission result");
    document.body.appendChild(this.el);
    this.el.addEventListener("click", (e) => { const b = e.target.closest("[data-a]"); if (!b) return; this.hide(); ({ retry: onRetry, next: () => onNext(this.env.id), menu: onMenu })[b.dataset.a](); });
  }
  /** Called when the bench finishes; waits a moment so the ending can be seen in the world first. */
  show(env, bench) {
    const record = saveScore(env.id, bench.finalScore);
    const ch = CHAPTERS[env.id]; this.env = env;
    if (this.onPreload) this.onPreload(ch.next.film);
    clearTimeout(this._t);
    this._t = setTimeout(() => {
      this.el.style.setProperty("--a", env.accent);
      const reason = bench.reason[0].toUpperCase() + bench.reason.slice(1);
      this.el.innerHTML = `<div class="box"><div class="res"><div class="out">${bench.success ? "Mission complete" : reason}</div>
          <div class="num">${bench.finalScore}<small> / 100</small></div><p class="sub">${Math.round(bench.time)} seconds${record && bench.finalScore > 0 ? ", your best so far" : ""}</p>
          ${bench.success ? `<p class="beat">${ch.won}</p>` : ""}
          <div class="play"><button class="cont" data-a="next">${ch.next.label}</button><button data-a="retry">Play again</button><button data-a="menu">All missions</button></div></div>
        ${INVITE()}</div>`;
      this.el.hidden = false;
    }, 1800);
  }
  /** After the ending film: the whole story is done. */
  finale(env) {
    this.env = env; clearTimeout(this._t); this.el.style.setProperty("--a", env.accent);
    this.el.innerHTML = `<div class="box"><div class="res"><div class="out">The end</div><p class="done">Thank you for playing.</p>
        <p class="sub">Every mission has other scenarios. Press New seed in the game to try one.</p>
        <div class="play"><button class="cont" data-a="menu">All missions</button><button data-a="retry">Play this one again</button></div></div>
      ${INVITE("That was the whole story. Want to be part of the next one?")}</div>`;
    this.el.hidden = false;
  }
  hide() { clearTimeout(this._t); this.el.hidden = true; }
}
