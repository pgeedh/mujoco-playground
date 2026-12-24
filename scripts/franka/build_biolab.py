"""Builds the BSL-4 biohazard lab (web/assets/scenes/franka_lab/biolab.xml).

Two Franka Panda arms (MuJoCo Menagerie model, Apache-2.0) stand at a lab bench. A rack of
sample tubes sits at the far LEFT where only the left arm can reach, a biohazard transport case at
the far RIGHT where only the right arm can reach, so each tube has to be handed over in the middle.
A SEAL button on the case finishes the job.

usage: python scripts/franka/build_biolab.py [path/to/menagerie/franka_emika_panda]
(the arm meshes are already in web/assets/scenes/franka_lab/assets; pass the path to refresh them)
"""
import copy, json, math, shutil, sys
import xml.etree.ElementTree as ET
from pathlib import Path

OUT = Path("web/assets/scenes/franka_lab")
OUT.mkdir(parents=True, exist_ok=True)
if len(sys.argv) > 1:
    src = Path(sys.argv[1]); shutil.copytree(src / "assets", OUT / "assets", dirs_exist_ok=True); shutil.copy(src / "LICENSE", OUT / "LICENSE_panda")
panda = ET.parse("scripts/franka/data/panda.xml").getroot()

TABLE_Z = 0.40
# Sample tubes: 50 mL polypropylene centrifuge tubes (30 x 118 mm, 13 g shell + 3.5 g cap) half full of liquid.
TUBE_R, TUBE_HALF, SHELL_M, CAP_M, LIQ_M = 0.015, 0.056, 0.013, 0.0035, 0.022
SLOSH_X, SLOSH_HZ, SLOSH_ZETA = 0.022, 1.7, 0.09     # liquid centre-of-mass travel (m), first slosh mode, damping ratio
TUBE_YS = [0.0, 0.08, 0.16, 0.24]; RACK_X = -0.60
RACK_FLOOR, SADDLE = 0.010, 0.006                      # base plate top, height the saddles lift a tube above it
TUBE_Z = TABLE_Z + RACK_FLOOR + SADDLE + TUBE_R
CASE = (0.60, 0.16); CASE_HX, CASE_HY, CASE_H = 0.115, 0.085, 0.105   # biohazard case: centre, outer half size, wall height
BUTTON = (0.60, -0.06)
AIRLOCK = (0.0, 0.14)         # pass-through tray in the middle, reachable by both arms
# Franka Panda joint friction (Coulomb, N m; identified values from Gaz et al., RA-L 2019)
FRICTION = [0.55, 0.87, 0.64, 1.28, 0.84, 0.30, 0.56]
RUBBER = "0.9 0.008 0.0002"   # silicone fingertip on polypropylene: sliding, torsional (m), rolling (m)

root = ET.Element("mujoco", model="biohazard_lab")
ET.SubElement(root, "compiler", angle="radian", meshdir="assets", autolimits="true")
# Elliptic cones + impratio + a few noslip sweeps: grasps are held by Coulomb friction and do not creep.
opt = ET.SubElement(root, "option", integrator="implicitfast", timestep="0.002", cone="elliptic", impratio="10", noslip_iterations="3", iterations="30", density="1.2", viscosity="1.8e-5")
ET.SubElement(root, "statistic", center="0 0 0.6", extent="1.6")
vis = ET.SubElement(root, "visual")
ET.SubElement(vis, "headlight", ambient="0.35 0.35 0.38", diffuse="0.55 0.55 0.55", specular="0.1 0.1 0.1")
root.append(copy.deepcopy(panda.find("default")))
asset = copy.deepcopy(panda.find("asset"))
MATS = {"floor": "0.55 0.6 0.62 1", "bench": "0.72 0.74 0.76 1", "bench_leg": "0.6 0.62 0.65 1", "prop": "0.8 0.8 0.85 1", "tube": "0.9 0.95 1 0.5", "case_red": "0.75 0.08 0.06 1", "button": "0.9 0.05 0.05 1"}
for n, rgba in MATS.items(): ET.SubElement(asset, "material", name=n, rgba=rgba)
root.append(asset)

def prefixed(elem, pre):
    e = copy.deepcopy(elem)
    for x in e.iter():
        for a in ("name", "joint", "joint1", "joint2", "tendon", "body1", "body2"):
            if a in x.attrib: x.set(a, pre + x.attrib[a])
    return e

wb = ET.SubElement(root, "worldbody")
ET.SubElement(wb, "light", name="key", pos="0 -0.5 2.4", dir="0 0.2 -1", diffuse="0.8 0.8 0.8", castshadow="true")
ET.SubElement(wb, "geom", name="floor", type="plane", size="4 4 0.05", material="floor")
def G(parent, **kw): return ET.SubElement(parent, "geom", **{k: str(v) for k, v in kw.items()})


# Everything on the lab side is drawn by web/src/robots/franka/visuals.js, attached to these bodies by name; the geoms in
# group 3 are the collision shapes (hidden in the browser, visible in `simulate` with group 3 on).
COL = {"group": 3}

# --- bench ---
bench = ET.SubElement(wb, "body", name="bench", pos="0 0 0")
G(bench, name="bench_top", type="box", size="0.95 0.5 0.02", pos=f"0 0 {TABLE_Z - 0.02}", material="bench", friction="0.45 0.005 0.0001", **COL)
# marine edge: the raised rim real lab benches have to keep spills (and rolling tubes) on the worktop
for px, py, sx, sy in ((0, 0.494, 0.95, 0.006), (0.944, 0, 0.006, 0.5), (-0.944, 0, 0.006, 0.5)):
    G(bench, type="box", size=f"{sx} {sy} 0.004", pos=f"{px} {py} {TABLE_Z + 0.004}", material="bench", **COL)
for x, y in [(-0.88, -0.43), (0.88, -0.43), (-0.88, 0.43), (0.88, 0.43)]:
    G(bench, type="box", size="0.03 0.03 0.18", pos=f"{x} {y} 0.18", material="bench_leg", **COL)

# --- two Panda arms, mirrored, both facing +y ---
for pre, x in (("l_", -0.38), ("r_", 0.38)):
    base = prefixed(panda.find("worldbody").find("body"), pre)
    base.set("pos", f"{x} -0.42 {TABLE_Z}"); base.set("quat", "0.7071068 0 0 0.7071068")
    for b in base.iter("body"):
        b.set("gravcomp", "1")                 # the Panda's controller compensates its own weight (not the payload's)
        if b.get("name") == pre + "hand": ET.SubElement(b, "site", name=pre + "grip", pos="0 0 0.1034", size="0.006", rgba="1 0.4 0 0")
        for g in b.findall("geom"):
            if "fingertip_pad" in g.get("class", ""): g.set("friction", RUBBER); g.set("condim", "4"); g.set("priority", "2"); g.set("solref", "0.006 1"); g.set("solimp", "0.95 0.99 0.001")
    for j in base.iter("joint"):
        k = j.get("name")[2:]
        if k.startswith("joint"): j.set("frictionloss", str(FRICTION[int(k[5:]) - 1])); j.set("damping", "1")
        else: j.set("damping", "8")
    wb.append(base)

# --- sample rack (left): base plate and two saddle combs; each tube lies in a cradle ---
rack = ET.SubElement(wb, "body", name="rack", pos=f"{RACK_X} 0.12 {TABLE_Z}")
G(rack, type="box", size=f"0.07 0.17 {RACK_FLOOR / 2}", pos=f"0 0 {RACK_FLOOR / 2}", **COL)
for y in TUBE_YS:
    for sx in (-0.043, 0.043):
        for sg in (-1, 1):                       # 45 degree saddle faces touching the tube
            c = TUBE_R + 0.004; oy, oz = sg * c * math.sin(math.pi / 4), -c * math.cos(math.pi / 4)
            G(rack, type="box", size="0.004 0.008 0.004", pos=f"{sx} {y - 0.12 + oy:.5f} {RACK_FLOOR + SADDLE + TUBE_R + oz:.5f}", euler=f"{sg * math.pi / 4:.5f} 0 0", friction="0.4 0.004 0.0001", **COL)

tubes = []
for i, y in enumerate(TUBE_YS):
    name = f"tube{i}"
    b = ET.SubElement(wb, "body", name=name, pos=f"{RACK_X} {y} {TUBE_Z}")
    ET.SubElement(b, "freejoint", name=name + "_joint")
    kw = dict(friction="0.35 0.003 0.0001", condim="4", solref="0.004 1", solimp="0.95 0.99 0.001", **COL)
    G(b, name=name + "_geom", type="cylinder", size=f"{TUBE_R} {TUBE_HALF}", euler="0 1.5708 0", mass=SHELL_M, **kw)
    G(b, name=name + "_cap", type="cylinder", size=f"{TUBE_R + 0.0022} 0.0065", pos=f"{TUBE_HALF + 0.0045} 0 0", euler="0 1.5708 0", mass=CAP_M, **kw)
    ET.SubElement(b, "site", name=name + "_shell", type="capsule", size=f"{TUBE_R + 0.005} {TUBE_HALF + 0.004}", euler="0 1.5708 0", rgba="0 0 0 0")
    # Sloshing liquid: half the tube's volume as a mass on the first slosh mode, free to run to the low end when tilted.
    w = 2 * math.pi * SLOSH_HZ
    liq = ET.SubElement(b, "body", name=f"liquid{i}", pos="-0.002 0 0")
    ET.SubElement(liq, "joint", name=f"slosh{i}", type="slide", axis="1 0 0", range=f"{-SLOSH_X} {SLOSH_X}", stiffness=f"{LIQ_M * w * w:.4f}", damping=f"{2 * SLOSH_ZETA * LIQ_M * w:.5f}", solreflimit="0.02 1")
    ET.SubElement(liq, "inertial", pos="0 0 0", mass=str(LIQ_M), diaginertia="1.6e-6 8e-6 8e-6")
    tubes.append((name, y))

# --- airlock pass-through tray (centre): silicone mat in a shallow steel tray ---
ax, ay = AIRLOCK
lock = ET.SubElement(wb, "body", name="airlock", pos=f"{ax} {ay} {TABLE_Z}")
G(lock, type="box", size="0.11 0.10 0.005", pos="0 0 0.005", friction="0.8 0.006 0.0005", solref="0.012 1", priority="1", condim="6", **COL)
for px, py, sx, sy in ((0, 0.097, 0.11, 0.003), (0, -0.097, 0.11, 0.003), (0.107, 0, 0.003, 0.1), (-0.107, 0, 0.003, 0.1)):
    G(lock, type="box", size=f"{sx} {sy} 0.007", pos=f"{px} {py} 0.012", **COL)

# --- biohazard case (right): foam-lined box with a motorised, damped lid that latches ---
cx, cy = CASE; t = 0.005
case = ET.SubElement(wb, "body", name="case", pos=f"{cx} {cy} {TABLE_Z}")
G(case, type="box", size=f"{CASE_HX} {CASE_HY} 0.006", pos="0 0 0.006", friction="0.9 0.01 0.001", solref="0.03 1", priority="1", condim="6", **COL)   # foam
for sg in (-1, 1):
    G(case, type="box", size=f"{CASE_HX} {t} {CASE_H / 2}", pos=f"0 {sg * (CASE_HY - t)} {CASE_H / 2}", **COL)
    G(case, type="box", size=f"{t} {CASE_HY} {CASE_H / 2}", pos=f"{sg * (CASE_HX - t)} 0 {CASE_H / 2}", **COL)
lid = ET.SubElement(case, "body", name="case_lid", pos=f"0 {CASE_HY} {CASE_H + 0.001}")
# angle 0 = shut, 2.2 rad = leaning open. Friction and a gas-spring-like damper hold and slow it.
ET.SubElement(lid, "joint", name="lid_hinge", type="hinge", axis="-1 0 0", range="0 2.2", damping="0.12", frictionloss="0.05", armature="0.0005")
G(lid, name="lid_geom", type="box", size=f"{CASE_HX} {CASE_HY} 0.006", pos=f"0 {-CASE_HY} 0.006", mass="0.32", **COL)

# --- SEAL button: a spring-loaded plunger ---
bx, by = BUTTON
base = ET.SubElement(wb, "body", name="button_base", pos=f"{bx} {by} {TABLE_Z}")
G(base, type="cylinder", size="0.036 0.008", pos="0 0 0.008", **COL)
btn = ET.SubElement(wb, "body", name="seal_button", pos=f"{bx} {by} {TABLE_Z + 0.028}")
ET.SubElement(btn, "joint", name="seal_slide", type="slide", axis="0 0 1", range="-0.022 0", stiffness="350", damping="6")
G(btn, name="seal_geom", type="cylinder", size="0.026 0.012", mass="0.05", solref="0.01 1", **COL)

# --- loose lab objects: light, dynamic, easy to knock over ---
PROPS = [  # name, type, half size, position, yaw, mass
    ("tipbox", "box", (0.061, 0.043, 0.030), (0.27, 0.395), 0.15, 0.140), ("wipes", "cylinder", (0.046, 0.070), (-0.30, 0.41), 0.0, 0.260),
    ("petri0", "cylinder", (0.045, 0.0075), (-0.09, 0.385), 0.0, 0.017), ("petri1", "cylinder", (0.045, 0.0075), (-0.088, 0.387), 0.0, 0.017),
    ("bottle", "cylinder", (0.034, 0.066), (0.085, 0.40), 0.0, 0.210), ("marker", "capsule", (0.0065, 0.058), (0.10, -0.12), 0.0, 0.011),
]
zstack = {}
for n, ty, sz, (px, py), yaw, m in PROPS:
    h = sz[2] if ty == "box" else sz[0] if ty == "capsule" else sz[1]
    z = TABLE_Z + h + 0.0005 + (0.0155 if n == "petri1" else 0)
    b = ET.SubElement(wb, "body", name=n, pos=f"{px} {py} {z}", euler=f"0 0 {yaw}")
    ET.SubElement(b, "joint", name=n + "_joint", type="free", damping=str(m * 0.0008), armature="0", frictionloss="0")
    kw = {"euler": "0 1.5708 0.4"} if ty == "capsule" else {}
    kw.update(friction="0.4 0.004 0.0003", solref="0.012 1.2", solimp="0.9 0.98 0.002", **COL)
    if ty == "cylinder":                            # square prisms: flat faces rest quietly where thin cylinders rock
        w = sz[0] * 0.76
        for k in range(2 if sz[0] > 0.04 and sz[1] > 0.02 else 1):
            G(b, type="box", size=f"{w:.5f} {w:.5f} {sz[1]}", euler=f"0 0 {k * math.pi / 4:.5f}", mass=m / (2 if sz[0] > 0.04 and sz[1] > 0.02 else 1), condim="4", **kw)
    else: G(b, name=n + "_geom", type=ty, size=" ".join(map(str, sz)), mass=m, condim="6" if ty == "capsule" else "4", **kw)

for tag in ("tendon", "equality", "contact"):
    sec = ET.SubElement(root, tag)
    for pre in ("l_", "r_"):
        for child in panda.find(tag): sec.append(prefixed(child, pre))
    if tag == "contact": ET.SubElement(sec, "exclude", body1="button_base", body2="seal_button")
act = ET.SubElement(root, "actuator")
for pre in ("l_", "r_"):
    for child in panda.find("actuator"):
        c = prefixed(child, pre)
        if c.get("tendon"):                       # about 20 N per finger on a 30 mm tube (the real hand does up to 70 N)
            c.set("gainprm", "0.4392 0 0"); c.set("biasprm", "0 -2800 -90"); c.set("forcerange", "-80 80")
        act.append(c)
# Lid motor: slow and weak enough to stall on an obstruction instead of crushing it.
ET.SubElement(act, "position", name="lid_motor", joint="lid_hinge", kp="1.6", dampratio="1", ctrlrange="0 2.2", forcerange="-0.9 0.9")
sen = ET.SubElement(root, "sensor")
for n, _ in tubes: ET.SubElement(sen, "touch", name=n + "_impact", site=n + "_shell")

ET.indent(root)
ET.ElementTree(root).write(OUT / "biolab.xml")

# Home keyframe: computed from the compiled model so extra degrees of freedom never shift the layout.
import mujoco, numpy as np
m = mujoco.MjModel.from_xml_path(str(OUT / "biolab.xml")); q = m.qpos0.copy(); c = np.zeros(m.nu)
HOME = [0, 0, 0, -1.57079, 0, 1.57079, -0.7853]
for pre in ("l_", "r_"):
    for k in range(7):
        q[m.joint(f"{pre}joint{k+1}").qposadr[0]] = HOME[k]; c[m.actuator(f"{pre}actuator{k+1}").id] = HOME[k]
    for k in (1, 2): q[m.joint(f"{pre}finger_joint{k}").qposadr[0]] = 0.04
    c[m.actuator(f"{pre}actuator8").id] = 255
q[m.joint("lid_hinge").qposadr[0]] = 2.2; c[m.actuator("lid_motor").id] = 2.2
# settle the loose objects so they start at rest
d = mujoco.MjData(m); d.qpos[:] = q; d.ctrl[:] = c
for _ in range(1500): mujoco.mj_step(m, d)
print("settled: max |qvel|", float(abs(d.qvel).max()), "ncon", d.ncon, "tube z", [round(float(d.body(n).xpos[2]), 4) for n, _ in tubes])
kf = ET.SubElement(root, "keyframe")
ET.SubElement(kf, "key", name="home", qpos=" ".join(f"{v:.6g}" for v in d.qpos), ctrl=" ".join(f"{v:.6g}" for v in c))
ET.indent(root)
ET.ElementTree(root).write(OUT / "biolab.xml")
files = sorted(str(p.relative_to(OUT)) for p in OUT.rglob("*") if p.is_file() and p.name != "manifest.json" and not p.name.startswith("LICENSE"))
(OUT / "manifest.json").write_text(json.dumps(files, indent=0))
print("wrote", OUT / "biolab.xml", "nq", m.nq, "nv", m.nv)
