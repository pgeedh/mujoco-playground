// Scripted player for tests: walks waypoint routes with the same keys a person uses. It knows where the leaks are, so it
// checks that the mission is physically achievable, not that it is easy. Works in node (sim.mjs) and pasted into the page.
export function autopilot(ctl, data) {
  const m = ctl.mission, home = [1.0, -3.6];
  // Aisle graph: nodes are open floor, edges are straight walkable lines.
  const N = { S: [0, 0], A: [4, 0], B: [7, 0], N1: [6.4, 2.7], N2: [8.4, 4.8], N3: [10.6, 5.3], N4: [13.6, 4.2], N5: [15.2, 2.3], E: [16.7, 1.0], NE: [17.2, 4.6], S1: [7.6, -3.0], S2: [8.9, -5.4], S3: [12.0, -5.3], S4: [13.6, -3.7], SE: [16.2, -3.4], V: [15.8, -4.6], W: [3.0, 4.6], T: home };
  const L = ["S-A", "A-B", "B-N1", "N1-N2", "N2-N3", "N3-N4", "N4-N5", "N5-E", "E-NE", "B-S1", "S1-S2", "S2-S3", "S3-S4", "S4-SE", "SE-E", "SE-V", "S4-V", "S-W", "A-W", "W-N1", "S-T", "A-T"].map((e) => e.split("-"));
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const path = (a, b) => { const D = { [a]: 0 }, P = {}, Q = new Set(Object.keys(N)); while (Q.size) { const u = [...Q].reduce((x, y) => ((D[y] ?? 1e9) < (D[x] ?? 1e9) ? y : x)); Q.delete(u); if (u === b) break; for (const e of L) if (e.includes(u)) { const v = e[0] === u ? e[1] : e[0], c = (D[u] ?? 1e9) + d(N[u], N[v]); if (c < (D[v] ?? 1e9)) { D[v] = c; P[v] = u; } } } const r = [b]; while (r[0] !== a && P[r[0]]) r.unshift(P[r[0]]); return r; };
  const SPOT = { L1: "N1", L2: "S2", L3: "E", L4: "V", L5: "W", L6: "NE" };          // where to stand to flag each leak
  const todo = m.sources.map((s) => SPOT[s.id]); let at = "S", route = [], state = "next";
  const f = () => {
    const p = m._pose(data), k = {}; ctl.anyInput = true;
    if (state === "next") {
      if (todo.length) { const len = (b) => path(at, b).reduce((s, q, i, a) => (i ? s + d(N[a[i - 1]], N[q]) : 0), 0); todo.sort((a, b) => len(a) - len(b)); f.target = todo.shift(); } else f.target = "T";
      route = path(at, f.target); state = "go";
    }
    if (state === "go") {
      if (!route.length) { state = f.target === "T" ? "report" : "flag"; at = f.target; }
      else { const g = N[route[0]], dist = d(g, [p.x, p.y]), e = Math.atan2(g[1] - p.y, g[0] - p.x) - p.yaw, a = Math.atan2(Math.sin(e), Math.cos(e));
        if (dist < 0.55) route.shift(); else { if (a > 0.12) k.KeyA = true; if (a < -0.12) k.KeyD = true; if (Math.abs(a) < 0.9) k.KeyW = true; } }
    } else if (state === "flag") { k.KeyF = true; state = "next"; } else if (state === "report") k.Enter = true;
    for (const c of ["KeyW", "KeyA", "KeyS", "KeyD", "KeyF", "Enter"]) ctl.keys[c] = !!k[c];
  };
  f.goal = () => `${state}:${route.join(">")}`;
  return f;
}
