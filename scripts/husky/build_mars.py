"""Builds the Mars sample-return scene.

  web/assets/scenes/rover_mars/mars.xml, mission.json    MuJoCo world + mission data
  web/assets/scenes/rover_mars/assets/terrain.hf         float32 heightfield (MuJoCo binary format); physics, the renderer and the JS
                                                         controller all read this one file, so they agree exactly
  web/assets/scenes/rover_mars/assets/soil.bin           soil zones, 2 bytes per cell (loose dune sand, bedrock); the rest is crusted plain
  web/assets/scenes/rover_mars/assets/rock*.obj          convex collision hulls of the boulder archetypes
  web/assets/textures/mars/{far.bin,rocks.bin}           render only: crater-rim landscape beyond the map, detailed boulder meshes

The Husky meshes (BSD-3, github.com/husky/husky) are already in the scene's assets folder."""
import json, math
from pathlib import Path
import numpy as np
from scipy.spatial import ConvexHull

OUT = Path("web/assets/scenes/rover_mars"); VIS = Path("web/assets/textures/mars"); VIS.mkdir(parents=True, exist_ok=True)
N, R = 385, 30.0                          # grid size (0.156 m cells), half-extent (m)
rng = np.random.default_rng(7)
xs = np.linspace(-R, R, N)
X, Y = np.meshgrid(xs, xs)               # row index -> y, col index -> x
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))

def noise(x, y, f, seed):
    """Gradient noise, about -1..1, defined everywhere (so the far landscape continues the map seamlessly)."""
    x, y = x * f, y * f; i, j = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64); u, v = x - i, y - j
    def g(a, b):
        h = (a * 374761393 + b * 668265263 + seed * 1442695041) & 0xFFFFFFFF; h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF; h ^= h >> 16
        t = h / 2**32 * 2 * np.pi; return np.cos(t), np.sin(t)
    fu, fv = u**3 * (u * (u * 6 - 15) + 10), v**3 * (v * (v * 6 - 15) + 10); out = 0
    for a, wa in ((0, 1 - fu), (1, fu)):
        for b, wb in ((0, 1 - fv), (1, fv)):
            gx, gy = g(i + a, j + b); out = out + wa * wb * (gx * (u - a) + gy * (v - b))
    return out * 1.5
def fbm(x, y, f, seed, n=4): return sum(noise(x, y, f * 2.03**k, seed + k) * 0.5**k for k in range(n))

# ---- terrain ----------------------------------------------------------------
LANDER = (-24.0, -24.0); START = (-15.5, -25.5)
SITES = {"alpha": (-7.0, -15.0), "home": LANDER, "sample0": (15.0, 11.0), "sample1": (10.0, -22.0), "sample2": (-20.0, 17.0), "sample3": (22.0, -4.0)}
CRATERS = [(-4, -2, 8.5, 0.8), (12, -14, 7.0, 0.7), (-16, 12, 7.5, 0.75), (18, 16, 6.0, 0.6), (2, 20, 5.0, 0.45)]
DUNES = [(2, -12.5, 5.0, 3.2, 0.5), (6, 4, 6.0, 4.0, 0.9), (-15, -3, 6.5, 3.6, 0.3), (17, -9, 5.0, 3.2, 1.2), (-24, 6, 4.5, 6.5, 0.2)]     # loose sand sheets: x, y, rx, ry, yaw
BEDROCK = [(15, 11, 3.6), (10, -22, 3.4), (-20, 17, 3.6), (22, -4, 3.4), (-7, -9, 3.2), (-1, 12, 4.0), (24, 24, 5.0), (-9, 24, 4.0), (25, -22, 4.0)]
def dune_weight(x, y):
    w = np.zeros_like(x); warp = 0.28 * fbm(x, y, 0.25, 40, 3)
    for cx, cy, rx, ry, a in DUNES:
        c, s = math.cos(a), math.sin(a); u, v = ((x - cx) * c + (y - cy) * s) / rx, (-(x - cx) * s + (y - cy) * c) / ry
        w = np.maximum(w, 1 - smooth(0.62, 1.02, np.hypot(u, v) + warp))
    return w
def rock_weight(x, y):
    w = np.zeros_like(x); warp = 0.35 * fbm(x, y, 0.4, 50, 4)
    for cx, cy, r in BEDROCK: w = np.maximum(w, 1 - smooth(0.7, 0.95, np.hypot(x - cx, y - cy) / r + warp))
    return w * (1 - dune_weight(x, y))
def terrain(x, y):
    h = 2.0 + 0.55 * noise(x, y, 0.045, 1) + 0.38 * noise(x, y, 0.1, 2) + 0.12 * noise(x, y, 0.24, 3)
    for cx, cy, cr, depth in CRATERS:
        r = np.hypot(x - cx, y - cy) * (1 + 0.08 * noise(x, y, 0.3, 9))
        h = h - np.where(r < cr, depth * np.clip(1 - (r / cr) ** 2, 0, None) ** 1.5, 0) + 0.2 * depth * np.exp(-(((r - cr) / (0.22 * cr)) ** 2))
    dw, rw = dune_weight(x, y), rock_weight(x, y)
    # transverse aeolian ridges: gentle windward slope, steep lee
    ph = (0.8 * x + 0.6 * y) / 2.6 + 0.5 * noise(x, y, 0.16, 12); p = ph - np.floor(ph)
    h = h + dw * (0.05 + 0.2 * np.where(p < 0.72, smooth(0, 0.72, p), 1 - smooth(0.72, 1, p)) * (0.7 + 0.5 * noise(x, y, 0.2, 13)))
    h = h + (1 - dw) * (0.022 * noise(x, y, 0.9, 20) + 0.012 * noise(x, y, 2.1, 21))
    # fractured, slightly raised bedrock plates
    pl = noise(x, y, 0.75, 30); h = h + rw * (0.03 + 0.035 * smooth(-0.05, 0.05, pl) + 0.02 * smooth(-0.04, 0.04, noise(x, y, 1.1, 31)))
    # the landscape beyond the map: mounds, then the crater rim
    d = np.hypot(x, y); th = np.arctan2(y, x)
    h = h + smooth(42, 110, d) * 2.2 * fbm(x, y, 0.022, 60, 4) - 2.0 * smooth(45, 160, d)
    ridge = 1 - np.sqrt(fbm(x, y, 0.0075, 70, 3) ** 2 + 0.03)
    h = h + smooth(150, 480, d) * (12 + 30 * smooth(0.25, 0.95, ridge) + 22 * noise(np.cos(th) * 3, np.sin(th) * 3, 1.0, 77))
    return h

H = terrain(X, Y)
for key, (cx, cy) in SITES.items():      # level pads at the sites
    r = np.hypot(X - cx, Y - cy); rad = 1.6 if key != "home" else 4.5
    w = smooth(rad, rad + 3.5, r); t = H[r < rad].mean(); H = H * w + (t + (H - t) * 0.12) * (1 - w)
H0 = float(H.min()); H = (H - H0).astype(np.float32); ZMAX = float(H.max())
with open(OUT / "assets" / "terrain.hf", "wb") as f: np.array([N, N], "<i4").tofile(f); H.astype("<f4").tofile(f)
S = 256; sx = (np.arange(S) + 0.5) / S * 2 * R - R; SX, SY = np.meshgrid(sx, sx)
np.stack([dune_weight(SX, SY), rock_weight(SX, SY)], -1).__mul__(255).round().astype(np.uint8).tofile(OUT / "assets" / "soil.bin")

def height_at(x, y):
    fx = (x + R) / (2 * R) * (N - 1); fy = (y + R) / (2 * R) * (N - 1)
    i0, j0 = int(np.clip(np.floor(fy), 0, N - 2)), int(np.clip(np.floor(fx), 0, N - 2)); ty, tx = fy - i0, fx - j0
    return float(H[i0, j0] * (1 - tx) * (1 - ty) + H[i0, j0 + 1] * tx * (1 - ty) + H[i0 + 1, j0] * (1 - tx) * ty + H[i0 + 1, j0 + 1] * tx * ty)

# Far landscape: rings that start exactly on the map's border vertices and grow geometrically (no seam).
border = [(xs[j], xs[0], H[0, j]) for j in range(N - 1)] + [(xs[-1], xs[i], H[i, -1]) for i in range(N - 1)] \
       + [(xs[j], xs[-1], H[-1, j]) for j in range(N - 1, 0, -1)] + [(xs[0], xs[i], H[i, 0]) for i in range(N - 1, 0, -1)]
border = np.array(border); scale = [1.0]; step = 0.006
while scale[-1] < 17: scale.append(scale[-1] + step); step *= 1.08
rings = []
for k, s in enumerate(scale):
    ang = np.arctan2(border[:, 1], border[:, 0]); sq = border[:, :2] * s; rd = np.stack([np.cos(ang), np.sin(ang)], 1) * R * s
    p = sq * (1 - smooth(1.2, 4, s)) + rd * smooth(1.2, 4, s); z = border[:, 2] if k == 0 else terrain(p[:, 0], p[:, 1]) - H0
    rings.append(np.column_stack([p, z]))
rings = np.array(rings, dtype=np.float32)
with open(VIS / "far.bin", "wb") as f: np.array(rings.shape[:2], "<i4").tofile(f); rings.tofile(f)

# ---- boulders: angular basalt, convex for physics, finely displaced for rendering -------------------------------
def icosphere(n):
    t = (1 + 5**0.5) / 2
    v = [np.array(p, float) / math.hypot(1, t) for p in [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]]
    f = [(0,11,5),(0,5,1),(0,1,7),(0,7,10),(0,10,11),(1,5,9),(5,11,4),(11,10,2),(10,7,6),(7,1,8),(3,9,4),(3,4,2),(3,2,6),(3,6,8),(3,8,9),(4,9,5),(2,4,11),(6,2,10),(8,6,7),(9,8,1)]
    for _ in range(n):
        cache, nf = {}, []
        def mid(a, b):
            k = (min(a, b), max(a, b))
            if k not in cache: m = v[a] + v[b]; v.append(m / np.linalg.norm(m)); cache[k] = len(v) - 1
            return cache[k]
        for a, b, c in f: ab, bc, ca = mid(a, b), mid(b, c), mid(c, a); nf += [(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)]
        f = nf
    return np.array(v), np.array(f, dtype=np.uint16)
NA = 10; dirs, faces = icosphere(4); arche, visv = [], []
for a in range(NA):
    n = rng.normal(size=(15, 3)); n /= np.linalg.norm(n, axis=1)[:, None]; d = rng.uniform(0.55, 0.92, 15)
    n = np.vstack([n, [[0, 0, -1]]]); d = np.append(d, 0.6)                          # a flat underside to rest on
    c = dirs @ n.T; r = np.minimum(1, np.where(c > 1e-3, d / np.maximum(c, 1e-3), 9).min(1)); P = dirs * r[:, None]
    hull = ConvexHull(P[::3]); hv = P[::3][hull.vertices]; hf = ConvexHull(hv)
    with open(OUT / "assets" / f"rock{a}.obj", "w") as f:
        for q in hv: f.write("v %.4f %.4f %.4f\n" % tuple(q))
        for t, eq in zip(hf.simplices, hf.equations):
            if np.dot(np.cross(hv[t[1]] - hv[t[0]], hv[t[2]] - hv[t[0]]), eq[:3]) < 0: t = t[::-1]
            f.write("f %d %d %d\n" % tuple(t + 1))
    q = P * 2.3 + a * 17
    rough = sum(0.5**k * (noise(q[:, 0] + 0.7 * q[:, 2], q[:, 1] - 0.6 * q[:, 2], 1.0 * 2**k, 90 + k) + noise(q[:, 2] + 5, q[:, 0] - q[:, 1], 1.0 * 2**k, 97 + k)) for k in range(4))
    visv.append(P * (1 - 0.03 + np.clip(0.035 * rough, -0.09, 0.03))[:, None]); arche.append([[round(float(x), 4) for x in (*n[k], d[k])] for k in range(len(d))])
with open(VIS / "rocks.bin", "wb") as f: np.array([NA, len(dirs), len(faces)], "<i4").tofile(f); np.array(visv, "<f4").tofile(f); faces.astype("<u2").tofile(f)

keep_clear = [np.array(p) for p in SITES.values()] + [np.array(START), np.array([-18.5, -28.5])]
def place(count, sizes, probs, clear):
    out = []
    while len(out) < count:
        x, y = rng.uniform(-R + 2, R - 2, 2)
        if any(np.hypot(x - p[0], y - p[1]) < clear for p in keep_clear) or any(np.hypot(x - q["x"], y - q["y"]) < 0.9 for q in rocks + out): continue
        if rng.random() < 0.8 * dune_weight(np.array(x), np.array(y)): continue             # sand buries most rocks
        s = float(rng.choice(sizes, p=probs) * rng.uniform(0.85, 1.15))
        out.append(dict(x=float(x), y=float(y), s=s, sy=float(rng.uniform(0.7, 1.1)), sz=float(rng.uniform(0.55, 0.9)), yaw=float(rng.uniform(0, 6.28)), a=int(rng.integers(NA))))
    return out
rocks = []; rocks += place(58, [0.22, 0.32, 0.45, 0.65, 0.95], [0.25, 0.32, 0.24, 0.14, 0.05], 5.0)      # embedded, immovable
nstatic = len(rocks); rocks += place(26, [0.09, 0.12, 0.16], [0.4, 0.35, 0.25], 3.0)                        # loose: 4 to 25 kg of basalt
rock_assets, rock_xml = [], []
for i, q in enumerate(rocks):
    dyn = i >= nstatic; s = q["s"]; q["z"] = height_at(q["x"], q["y"]) + s * q["sz"] * (0.62 if dyn else 0.28) + (0.03 if dyn else 0)
    rock_assets.append(f'    <mesh name="rk{i}" file="rock{q["a"]}.obj" scale="{s:.4f} {s*q["sy"]:.4f} {s*q["sz"]:.4f}"/>')
    g = f'<geom name="rock{i}" type="mesh" mesh="rk{i}" group="3" contype="3" conaffinity="3" friction="0.75 0.01 0.001" density="2900"/>'
    rock_xml.append(f'    <body name="rockb{i}" pos="{q["x"]:.4f} {q["y"]:.4f} {q["z"]:.4f}" quat="{math.cos(q["yaw"]/2):.6f} 0 0 {math.sin(q["yaw"]/2):.6f}">{"<freejoint/>" if dyn else ""}{g}</body>')

# ---- Husky --------------------------------------------------------------------
WB, TR, WZ, WR, WW = 0.512, 0.555, 0.03282, 0.1651, 0.1143
BASE_Z = WR - WZ                          # base_link origin height above ground
wheels = []
for name, sx, sy in (("fl", 1, 1), ("fr", 1, -1), ("rl", -1, 1), ("rr", -1, -1)):
    wheels.append(f'''      <body name="wheel_{name}" pos="{sx*WB/2} {sy*TR/2} {WZ}">
        <joint name="wj_{name}" axis="0 1 0" damping="0.2" armature="0.01"/>
        <geom type="cylinder" size="{WR} {WW/2}" euler="1.5708 0 0" mass="2.64" friction="0.7 0.01 0.001" rgba="0 0 0 0" condim="3" contype="2" conaffinity="2"/>
        <geom type="mesh" mesh="wheel" contype="0" conaffinity="0" material="tire" mass="0"/>
      </body>''')

sz0 = height_at(*START) + BASE_Z + 0.04
LX, LY = LANDER
lz = height_at(LX, LY)
fence = "\n".join(f'    <geom name="fence{i}" type="box" size="{a} {b} 4" pos="{x} {y} 3" rgba="0 0 0 0" contype="3" conaffinity="3" friction="0.1 0 0"/>'
                  for i, (a, b, x, y) in enumerate(((0.2, R, R - 0.4, 0), (0.2, R, 0.4 - R, 0), (R, 0.2, 0, R - 0.4), (R, 0.2, 0, 0.4 - R))))      # invisible edge of the operations area
lander_legs = [f'      <geom type="capsule" size="0.045" fromto="{0.8*math.cos(a):.3f} {0.8*math.sin(a):.3f} 0.95 {1.35*math.cos(a):.3f} {1.35*math.sin(a):.3f} 0.08" rgba="0 0 0 0" contype="3" conaffinity="3"/>'
               for a in (math.pi / 2, math.pi * 7 / 6, math.pi * 11 / 6)]
def beacon(name, key, xy):
    return f'''    <body name="beacon_{name}" mocap="true" pos="{xy[0]} {xy[1]} {height_at(*xy):.3f}">
      <geom type="cylinder" size="0.012 0.95" pos="0 0 0.95" material="mast" contype="0" conaffinity="0"/>
      <geom type="sphere" size="0.035" pos="0 0 1.95" material="strobe_{key}" contype="0" conaffinity="0"/></body>'''
beacons = [beacon("alpha", "a", SITES["alpha"]), beacon("sample", "s", SITES["sample0"]), beacon("home", "h", (LX + 4, LY))]
xml = f'''<mujoco model="rover_mars">
  <compiler angle="radian" meshdir="assets" texturedir="assets"/>
  <option timestep="0.004" integrator="implicitfast" gravity="0 0 -3.71"><flag sleep="enable"/></option>
  <statistic center="0 0 1" extent="45"/>
  <visual><headlight ambient="0.45 0.35 0.3" diffuse="0.55 0.45 0.4" specular="0.05 0.05 0.05"/></visual>
  <asset>
    <hfield name="mars" content_type="image/vnd.mujoco.hfield" file="terrain.hf" size="{R} {R} {ZMAX:.6f} 0.5"/>
{chr(10).join(rock_assets)}
    <mesh name="base_link" file="base_link.stl"/>
    <mesh name="top_chassis" file="top_chassis.stl"/>
    <mesh name="user_rail" file="user_rail.stl"/>
    <mesh name="top_plate" file="top_plate.stl"/>
    <mesh name="wheel" file="wheel.stl" scale="0.93 1 0.93"/>
    <material name="husky_yellow" rgba="0.98 0.78 0.1 1"/>
    <material name="husky_black" rgba="0.12 0.12 0.13 1"/>
    <material name="tire" rgba="0.1 0.1 0.1 1"/>
    <material name="steel" rgba="0.7 0.72 0.75 1"/>
    <material name="mast" rgba="0.75 0.76 0.78 1"/>
    <material name="strobe_a" rgba="0.2 0.55 1 1" emission="1"/>
    <material name="strobe_s" rgba="0.2 1 0.55 1" emission="1"/>
    <material name="strobe_h" rgba="1 0.8 0.2 1" emission="1"/>
    <material name="sample_mat" rgba="0.8 0.8 0.82 1"/>
  </asset>
  <worldbody>
    <geom name="terrain" type="hfield" hfield="mars" friction="0.75 0.01 0.001" group="3"/>
{fence}
{chr(10).join(rock_xml)}
    <!-- collision shapes only; the lander model is built in visuals.js -->
    <body name="lander" pos="{LX} {LY} {lz:.3f}">
      <geom type="cylinder" size="0.95 0.2" pos="0 0 1.05" rgba="0 0 0 0" contype="3" conaffinity="3"/>
{chr(10).join(lander_legs)}
    </body>
{chr(10).join(beacons)}
    <body name="sample" mocap="true" pos="{SITES['sample0'][0]} {SITES['sample0'][1]} {height_at(*SITES['sample0'])+0.2:.3f}">
      <geom type="capsule" size="0.0135 0.06" material="sample_mat" contype="0" conaffinity="0"/></body>
    <body name="husky" pos="{START[0]} {START[1]} {sz0:.3f}" quat="1 0 0 0">
      <freejoint name="husky_free"/>
      <inertial mass="46.034" pos="0 0 0.062" diaginertia="0.6022 1.7386 2.0296"/>
      <geom type="mesh" mesh="base_link" material="husky_black" contype="0" conaffinity="0" mass="0"/>
      <geom type="mesh" mesh="top_chassis" material="husky_yellow" contype="0" conaffinity="0" mass="0"/>
      <geom type="mesh" mesh="user_rail" pos="0.0 0 0.2237" material="steel" contype="0" conaffinity="0" mass="0"/>
      <geom type="mesh" mesh="top_plate" pos="0 0 0.2237" material="steel" contype="0" conaffinity="0" mass="0"/>
      <geom type="box" size="0.03 0.27 0.03" pos="0.455 0 0.06" material="husky_black" contype="0" conaffinity="0" mass="0"/>
      <geom type="box" size="0.03 0.27 0.03" pos="-0.455 0 0.06" material="husky_black" contype="0" conaffinity="0" mass="0"/>
      <geom name="chassis_low" type="box" size="0.4937 0.28545 0.0309" pos="0 0 0.0619" mass="0" friction="0.6 0.01 0.001" rgba="0 0 0 0"/>
      <geom name="chassis_top" type="box" size="0.395 0.28545 0.0519" pos="0 0 0.1756" mass="0" friction="0.6 0.01 0.001" rgba="0 0 0 0"/>
      <site name="lidar" pos="0.5 0 0.05" size="0.01"/>
      <site name="bumper" type="box" size="0.52 0.31 0.12" pos="0 0 0.12" rgba="0 0 0 0"/>
      <site name="imu" pos="0.19 0 0.149"/>
{chr(10).join(wheels)}
    </body>
  </worldbody>
  <actuator>
    <velocity name="a_fl" joint="wj_fl" kv="150" ctrlrange="-14 14" forcerange="-24 24"/>
    <velocity name="a_fr" joint="wj_fr" kv="150" ctrlrange="-14 14" forcerange="-24 24"/>
    <velocity name="a_rl" joint="wj_rl" kv="150" ctrlrange="-14 14" forcerange="-24 24"/>
    <velocity name="a_rr" joint="wj_rr" kv="150" ctrlrange="-14 14" forcerange="-24 24"/>
  </actuator>
  <sensor>
    <touch name="bump" site="bumper"/>
  </sensor>
</mujoco>
'''
(OUT / "mars.xml").write_text(xml)

# Let the loose rocks settle once, so they start (and sleep) at rest.
import mujoco
m = mujoco.MjModel.from_xml_string(xml.replace('<flag sleep="enable"/>', ""), {p.name: p.read_bytes() for p in (OUT / "assets").iterdir()})
d = mujoco.MjData(m)
for _ in range(1500): mujoco.mj_step(m, d); d.qvel[:] *= 0.995
for i, q in enumerate(rocks):
    b = mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_BODY, f"rockb{i}"); p, w = d.xpos[b], d.xquat[b]
    if i >= nstatic:
        old = f'<body name="rockb{i}" pos="{q["x"]:.4f} {q["y"]:.4f} {q["z"]:.4f}" quat="{math.cos(q["yaw"]/2):.6f} 0 0 {math.sin(q["yaw"]/2):.6f}">'; assert old in xml
        xml = xml.replace(old, f'<body name="rockb{i}" pos="{p[0]:.4f} {p[1]:.4f} {p[2]:.4f}" quat="{w[0]:.6f} {w[1]:.6f} {w[2]:.6f} {w[3]:.6f}">')
    q.update(p=[round(float(v), 4) for v in p], q=[round(float(v), 5) for v in w], dyn=i >= nstatic, mass=round(float(m.body_mass[b]), 1))
(OUT / "mars.xml").write_text(xml)
meta = {"half_extent": R, "zmax": round(ZMAX, 4), "n": N, "heightmap": "assets/terrain.hf", "soil": "assets/soil.bin", "soil_n": S, "lander": LANDER, "start": START, "alpha": SITES["alpha"],
        "samples": [SITES[f"sample{i}"] for i in range(4)], "archetypes": arche,
        "rocks": [{k: (round(v, 4) if isinstance(v, float) else v) for k, v in q.items() if k in ("s", "sy", "sz", "a", "p", "q", "dyn", "mass")} for q in rocks]}
(OUT / "mission.json").write_text(json.dumps(meta))
files = sorted(str(p.relative_to(OUT)) for p in OUT.rglob("*") if p.is_file() and p.name != "manifest.json" and not p.name.startswith(("LICENSE", ".")))
(OUT / "manifest.json").write_text(json.dumps(files, indent=0))
sl = np.degrees(np.arctan(np.hypot(*np.gradient(H, xs, xs))))
print(f"mars.xml: {len(rocks)} rocks ({len(rocks)-nstatic} loose, {min(q['mass'] for q in rocks[nstatic:])}-{max(q['mass'] for q in rocks[nstatic:])} kg), relief {ZMAX:.2f} m, slope p50/p95/max {np.percentile(sl,50):.0f}/{np.percentile(sl,95):.0f}/{sl.max():.0f} deg, far rings {rings.shape}, far max {rings[...,2].max():.0f} m")
