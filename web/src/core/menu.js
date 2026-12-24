// Home screen: three full-height mission panels (one per environment in envs.js) that open up as you point at them.
import { ENVS } from "./envs.js";
import { SUBSTACK, TADASHI } from "./home/links.js";
import { bestScore } from "./home/scores.js";

const CSS = `
#menu{position:fixed;inset:0;z-index:2000;display:flex;flex-direction:column;background:#0d0f11;color:#f5f3ef;font:16px/1.5 "Avenir Next",Avenir,"Segoe UI",system-ui,sans-serif}
#menu[hidden],#change-robot[hidden]{display:none}
#menu header{display:flex;align-items:baseline;gap:8px 28px;flex-wrap:wrap;padding:20px clamp(16px,3vw,36px) 16px}
#menu h1{margin:0;font-weight:700;font-size:clamp(24px,3vw,38px);line-height:1.1;letter-spacing:-.025em}
#menu header p{margin:0;color:#b9b5ad;max-width:62ch}
#menu .cards{flex:1;display:flex;gap:4px;min-height:0}
#menu .card{position:relative;flex:1 1 0;min-width:0;border:0;padding:0;overflow:hidden;color:inherit;font:inherit;text-align:left;cursor:pointer;background:#1a1d20;transition:flex-grow .55s cubic-bezier(.2,.8,.2,1)}
#menu .card img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:var(--f,50% 50%);filter:brightness(.72) saturate(.85);transform:scale(1.06) translate(var(--px,0),var(--py,0));transition:filter .4s}
#menu .card::after{content:"";position:absolute;inset:0;background:linear-gradient(transparent 35%,rgba(9,10,12,.9))}
#menu .card.on{flex-grow:2.1}
#menu .card.on img{filter:none}
#menu .card:focus-visible{outline:3px solid var(--a);outline-offset:-5px}
#menu .txt{position:absolute;z-index:1;left:0;bottom:0;box-sizing:border-box;width:min(520px,100%);padding:clamp(16px,2.2vw,32px)}
#menu .robot{color:var(--a);font-weight:600}
#menu .txt b{display:block;font-weight:700;font-size:clamp(24px,2.7vw,40px);line-height:1.08;letter-spacing:-.02em;text-wrap:balance}
#menu .more{display:grid;grid-template-rows:0fr;opacity:0;transition:grid-template-rows .45s cubic-bezier(.2,.8,.2,1),opacity .3s}
#menu .in{display:block;overflow:hidden;min-height:0}
#menu .on .more{grid-template-rows:1fr;opacity:1}
#menu .more p{margin:10px 0 16px;max-width:44ch;color:#e4e0d9}
#menu .go{display:inline-block;background:var(--a);color:#14100a;font-weight:700;border-radius:8px;padding:10px 20px}
#menu .best{margin-left:14px;font-variant-numeric:tabular-nums}
#menu footer{display:flex;gap:6px 24px;flex-wrap:wrap;padding:12px clamp(16px,3vw,36px);font-size:14px;color:#a9a59d}
#menu footer a{color:#f5f3ef;text-underline-offset:3px}
#menu footer span{margin-right:auto}
#menu footer img{width:18px;height:18px;vertical-align:-4px;margin-right:6px}
#menu .kb{display:none}@media (hover:none) and (pointer:coarse){#menu .kb{display:inline}}
#change-robot{position:fixed;top:10px;left:10px;z-index:1000;border:0;border-radius:8px;padding:8px 12px;cursor:pointer;font:13px "Avenir Next",Avenir,"Segoe UI",system-ui,sans-serif;color:#fff;background:rgba(0,0,0,.55)}
#change-robot:hover{background:rgba(0,0,0,.75)}
@media (max-width:760px){#menu .cards{flex-direction:column}#menu .txt{padding:14px 16px}#menu header p{font-size:14px}}
@media (max-height:560px){#menu header p,#menu .more p{display:none}#menu .more>span{padding-top:8px}#menu header{padding:10px 16px}}
@media (prefers-reduced-motion:reduce){#menu .card,#menu .card img,#menu .more{transition:none}}
`;

export function initMenu({ onStart, onOpen, isBusy = () => false }) {
  const style = document.createElement("style"); style.textContent = CSS; document.head.appendChild(style);
  const menu = document.createElement("div"); menu.id = "menu";
  menu.innerHTML = `<header><h1>Can you operate a robot?</h1><p>Pick a mission. The robots run on real physics, right here in your browser, and every run is scored.<span class="kb"> You’ll need a keyboard to drive them.</span></p></header>
    <div class="cards">${ENVS.map((r, i) => `<button class="card" data-id="${r.id}" style="--a:${r.accent};--f:${r.focus || "50% 50%"}">
      <img src="./assets/home/${r.id}.webp" alt="" draggable="false"><span class="txt"><span class="robot">${r.name}</span><b>${r.title}</b>
      <span class="more"><span class="in"><p>${r.pitch}</p><span class="go">Play (${i + 1})</span><span class="best"></span></span></span></span></button>`).join("")}</div>
    <footer><span>Made by Pruthvi Geedh</span><a href="${SUBSTACK("home")}" target="_blank" rel="noopener">Physical I/O newsletter</a><a href="${TADASHI("home")}" target="_blank" rel="noopener"><img src="./assets/home/tadashi.webp" alt="">Tadashi for robotics papers</a></footer>`;
  document.body.appendChild(menu);
  const change = document.createElement("button"); change.id = "change-robot"; change.textContent = "Change mission (Esc)"; change.hidden = true; document.body.appendChild(change);

  const cards = [...menu.querySelectorAll(".card")], light = (c) => cards.forEach((x) => x.classList.toggle("on", x === c));
  const scores = () => cards.forEach((c) => { const s = bestScore(c.dataset.id); c.querySelector(".best").textContent = s === undefined ? "" : `Your best: ${s}`; });
  const start = (id) => { if (isBusy()) return; menu.hidden = true; change.hidden = false; if (document.activeElement) document.activeElement.blur(); onStart(id); };
  const open = () => { if (isBusy()) return; scores(); menu.hidden = false; change.hidden = true; onOpen && onOpen(); };
  const still = matchMedia("(prefers-reduced-motion:reduce)").matches;
  cards.forEach((c) => {
    c.addEventListener("click", () => start(c.dataset.id));
    c.addEventListener("focus", () => light(c));
    c.addEventListener("pointerenter", () => light(c));
    if (!still) c.addEventListener("pointermove", (e) => { const r = c.getBoundingClientRect(); c.style.setProperty("--px", `${((e.clientX - r.left) / r.width - 0.5) * -14}px`); c.style.setProperty("--py", `${((e.clientY - r.top) / r.height - 0.5) * -10}px`); });
  });
  light(cards[0]); scores();
  change.addEventListener("click", open);
  window.addEventListener("keydown", (e) => {
    if (menu.hidden) { if (e.code === "Escape") open(); return; }
    const idx = ["Digit1", "Digit2", "Digit3"].indexOf(e.code), cur = cards.findIndex((c) => c.classList.contains("on"));
    if (idx >= 0) start(ENVS[idx].id);
    else if (e.code === "ArrowRight" || e.code === "ArrowDown") cards[(cur + 1) % cards.length].focus();
    else if (e.code === "ArrowLeft" || e.code === "ArrowUp") cards[(cur + cards.length - 1) % cards.length].focus();
    else if (e.code === "Enter" && document.activeElement === document.body) start(cards[cur].dataset.id);
  });
  return { open, start };
}
