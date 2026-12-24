// What phones see: the story films as a preview, and where to follow along. The game itself is never downloaded.
import { SUBSTACK, LINKEDIN } from "./links.js";

const CSS = `
#phone{position:fixed;inset:0;overflow:auto;background:#0d0f11;color:#f5f3ef;font:17px/1.5 "Avenir Next",Avenir,"Segoe UI",system-ui,sans-serif;display:flex;flex-direction:column}
#phone .reel{position:relative;flex:1 1 46%;min-height:220px;overflow:hidden;background:#1a1d20 url(./assets/story/phone.webp) center/cover}
#phone video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 55%}
#phone .reel::after{content:"";position:absolute;inset:0;background:linear-gradient(transparent 60%,#0d0f11)}
#phone .cap{position:absolute;z-index:1;left:22px;right:22px;bottom:14px;margin:0;font-weight:600}
#phone .txt{padding:10px 22px max(24px,env(safe-area-inset-bottom))}
#phone h1{margin:0 0 10px;font-weight:700;font-size:clamp(32px,10vw,42px);line-height:1.04;letter-spacing:-.025em;text-wrap:balance}
#phone .txt p{margin:0 0 20px;color:#cfcac2;text-wrap:pretty}
#phone a{display:block;padding:14px 16px;border-radius:10px;border:1px solid rgba(255,255,255,.28);color:inherit;font-weight:700;text-align:center;text-decoration:none}
#phone a+a{margin-top:10px}
#phone a.main{background:#ff9a5c;border-color:#ff9a5c;color:#14100a}
#phone a:focus-visible{outline:3px solid #fff;outline-offset:2px}
@media (orientation:landscape){#phone{flex-direction:row}#phone .reel{flex:1 1 50%}#phone .txt{flex:1 1 50%;overflow:auto;padding-top:22px}#phone h1{font-size:28px}}
`;
const REEL = [[0, "A rover finds something alive on Mars."], [4.17, "Two robot arms have to contain it."], [8.67, "Then a humanoid walks into the reactor."]];   // cuts printed by encode_films.py

export function showPhonePreview() {
  const st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
  document.getElementById("controls-help")?.remove();
  const el = document.createElement("main"); el.id = "phone";
  el.innerHTML = `<div class="reel"><video muted autoplay loop playsinline></video><p class="cap"></p></div>
    <div class="txt"><h1>Can you operate a robot?</h1>
      <p>This game is made for a bigger screen. Open this page on a laptop, desktop or tablet to drive all three robots. Until then, come and follow what I’m building.</p>
      <a class="main" href="${SUBSTACK("phone")}" target="_blank" rel="noopener">Subscribe on Substack</a>
      <a href="${LINKEDIN}" target="_blank" rel="noopener">Follow me on LinkedIn</a></div>`;
  document.body.appendChild(el);
  const v = el.querySelector("video"), cap = el.querySelector(".cap");
  v.addEventListener("timeupdate", () => { const t = REEL.findLast(([at]) => v.currentTime >= at)[1]; if (cap.textContent !== t) cap.textContent = t; });
  cap.textContent = REEL[0][1]; v.src = "./assets/story/phone.mp4"; v.play().catch(() => {});      // blocked autoplay: the still behind it stays
}
