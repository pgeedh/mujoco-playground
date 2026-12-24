// On-screen buttons for tablets. They send the same key events a keyboard would, so the missions need no changes.
const CSS = `
#touch{position:fixed;inset:auto 0 max(16px,env(safe-area-inset-bottom)) 0;z-index:1100;display:flex;justify-content:space-between;align-items:flex-end;padding:0 20px;pointer-events:none;font:600 15px/1.2 "Avenir Next",Avenir,"Segoe UI",system-ui,sans-serif}
#touch[hidden]{display:none}
#touch .pad{display:grid;grid-template-columns:repeat(3,78px);gap:8px}
#touch .acts{display:flex;flex-wrap:wrap-reverse;justify-content:flex-end;gap:8px;max-width:350px}
#touch button{pointer-events:auto;touch-action:none;min-width:78px;height:66px;padding:0 10px;border:1px solid rgba(255,255,255,.35);border-radius:14px;background:rgba(13,15,17,.6);color:#fff;font:inherit;-webkit-user-select:none;user-select:none}
#touch button.on{background:#f5f3ef;color:#14100a}
body.tablet #controls-help{top:64px;bottom:auto !important;max-width:25vw !important}
body.tablet #help-keys{display:none}
body.tablet #minimap,body.tablet #plantmap{top:64px;bottom:auto !important}
`;
const PAD = [["KeyW", "Forward", 2, 1], ["KeyA", "Left", 1, 2], ["KeyS", "Back", 2, 2], ["KeyD", "Right", 3, 2]];
const ACTS = {
  rover: [["KeyE", "Drill"], ["Space", "Brake"], ["KeyM", "Map"], ["KeyC", "Camera"]],
  franka: [["KeyF", "Down"], ["KeyR", "Up"], ["Space", "Grip"], ["Tab", "Switch arm"], ["KeyQ", "Turn left"], ["KeyE", "Turn right"], ["KeyC", "View"]],
  g1: [["KeyF", "Flag"], ["KeyG", "Undo flag"], ["Enter", "Report"], ["KeyM", "Map"], ["ShiftLeft", "Faster"], ["KeyC", "Camera"]],
};

export class TouchControls {
  constructor() {
    const st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
    document.body.classList.add("tablet");
    this.el = document.createElement("div"); this.el.id = "touch"; this.el.hidden = true; document.body.appendChild(this.el);
    this.held = new Map();                                                       // pointer id -> button
    const send = (type, b) => window.dispatchEvent(new KeyboardEvent(type, { code: b.dataset.k, bubbles: true, cancelable: true }));
    this.el.addEventListener("pointerdown", (e) => { const b = e.target.closest("button"); if (!b) return; e.preventDefault(); b.setPointerCapture(e.pointerId); this.held.set(e.pointerId, b); b.classList.add("on"); send("keydown", b); });
    const up = (e) => { const b = this.held.get(e.pointerId); if (!b) return; this.held.delete(e.pointerId); b.classList.remove("on"); send("keyup", b); };
    for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) this.el.addEventListener(t, up);
    this.el.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  show(id) {
    const btn = ([k, t, col, row]) => `<button data-k="${k}"${col ? ` style="grid-area:${row}/${col}"` : ""}>${t}</button>`;
    this.el.innerHTML = `<div class="pad">${PAD.map(btn).join("")}</div><div class="acts">${ACTS[id].map(btn).join("")}</div>`; this.el.hidden = false;
  }
  hide() { this.el.hidden = true; }
}
