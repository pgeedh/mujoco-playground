"""Builds the nuclear power plant for the Unitree G1 investigation mission:
web/assets/scenes/g1_plant/plant.xml (the MuJoCo world: colliders, wet floor, loose objects) and
plant_mission.json (leaks, steam jets, radiation absorbers, layout), which the physics, the radiation model,
the plan map and the three.js set dressing (web/src/robots/g1/visuals.js) all read, so there is one source of truth.

Static colliders are simple primitives in geom group 3 (press 3 in MuJoCo's simulate to see them); the
browser draws the detailed plant instead. usage: python3 scripts/g1/build_plant.py"""
import json, math
from pathlib import Path

OUT = Path("web/assets/scenes/g1_plant"); OUT.mkdir(parents=True, exist_ok=True)
X0, X1, Y0, Y1 = -3.0, 21.0, -9.0, 9.0
g, bodies, shapes, absorbers = [], [], [], []

def col(t, size, pos, mat="equipment", extra=""):
    g.append(f'    <geom class="solid" type="{t}" size="{size}" pos="{pos}" material="{mat}" {extra}/>')
def cyl(x, y, r, h, mat="equipment", z0=0.0): col("cylinder", f"{r} {h/2}", f"{x} {y} {z0 + h/2}", mat)
def box(x0, x1, y0, y1, z0, z1, mat="equipment"): col("box", f"{(x1-x0)/2} {(y1-y0)/2} {(z1-z0)/2}", f"{(x0+x1)/2} {(y0+y1)/2} {(z0+z1)/2}", mat)
def circle_shape(x, y, r, name): shapes.append({"t": "circle", "x": x, "y": y, "r": r, "name": name})
def rect_shape(x0, x1, y0, y1, name): shapes.append({"t": "rect", "x0": x0, "x1": x1, "y0": y0, "y1": y1, "name": name})
# Linear attenuation coefficients for the 6.13 MeV gamma of N-16 (activated primary coolant), 1/m:
# mass coefficient (NIST XCOM) x density. Homogenised values for vessels full of steel, water and steam.
MU = {"concrete": 6.3, "water": 2.77, "steel": 24.0, "steam_generator": 3.2, "pressurizer": 3.0, "pump": 14.0, "turbine": 7.0}
def absorb_circle(x, y, r, h, mu, core=None): absorbers.append({"t": "circle", "x": x, "y": y, "r": r, "h": h, "mu": mu, **({"core": core} if core else {})})
def absorb_rect(x0, x1, y0, y1, h, mu): absorbers.append({"t": "rect", "x0": x0, "x1": x1, "y0": y0, "y1": y1, "h": h, "mu": mu})

# --- shell ---
box(X0 - 0.4, X1 + 0.4, Y1, Y1 + 0.4, 0, 5, "wall"); box(X0 - 0.4, X1 + 0.4, Y0 - 0.4, Y0, 0, 5, "wall")
box(X1, X1 + 0.4, Y0, Y1, 0, 5, "wall"); box(X0 - 0.4, X0, Y0, Y1, 0, 5, "wall")
# --- reactor: vessel inside a concrete bio-shield on a raised plinth ---
RX, RY = 12.0, 0.0
cyl(RX, RY, 3.4, 0.5, "concrete"); cyl(RX, RY, 2.4, 6.0, "concrete"); circle_shape(RX, RY, 2.4, "Reactor vessel")
absorb_circle(RX, RY, 2.4, 6.0, MU["concrete"], {"r": 1.6, "mu": MU["water"]})
# --- steam generators, pressurizer, coolant pumps ---
SG = [(7.0, 6.0), (7.0, -6.0)]
for i, (x, y) in enumerate(SG): cyl(x, y, 1.25, 7.0); circle_shape(x, y, 1.25, f"Steam generator {'AB'[i]}"); absorb_circle(x, y, 1.25, 7.0, MU["steam_generator"])
PZR = (15.5, 5.5); cyl(*PZR, 0.9, 6.0); circle_shape(*PZR, 0.9, "Pressurizer"); absorb_circle(*PZR, 0.9, 6.0, MU["pressurizer"])
PUMPS = [(9.6, 3.4), (9.6, -3.4)]
for x, y in PUMPS: cyl(x, y, 0.68, 3.4); circle_shape(x, y, 0.68, "Coolant pump"); absorb_circle(x, y, 0.55, 3.0, MU["pump"])
# --- turbine and generator on a common pedestal ---
box(17.8, 20.6, -6.9, 3.9, 0, 0.7, "concrete"); box(18.0, 20.4, -6.8, 3.8, 0.7, 2.9); rect_shape(17.8, 20.6, -6.9, 3.9, "Turbine hall")
absorb_rect(18.0, 20.4, -6.8, 3.8, 2.9, MU["turbine"])
# --- concrete radiation shields ---
SHIELDS = [(4.8, 5.3, -3.6, -1.0), (13.4, 13.9, -8.4, -4.4), (9.2, 9.7, 6.0, 8.8)]
for s in SHIELDS: box(*s, 0, 3.3, "concrete"); rect_shape(*s, "Concrete shield"); absorb_rect(*s, 3.3, MU["concrete"])
# --- control terminal ---
TERM = (1.0, -5.0)
box(TERM[0] - 0.95, TERM[0] + 0.95, TERM[1] - 0.45, TERM[1] + 0.45, 0, 1.0); rect_shape(TERM[0] - 0.9, TERM[0] + 0.9, TERM[1] - 0.45, TERM[1] + 0.45, "Control terminal")
cyl(TERM[0] - 1.25, TERM[1] + 0.35, 0.05, 2.0)
# --- service catwalk along the south wall, with its columns and stair ---
CATWALK = {"x0": 8.6, "x1": 17.6, "y0": -8.65, "y1": -7.55, "z": 3.9, "stair_x": 3.4, "columns": [9.0, 13.0, 17.3]}
box(CATWALK["x0"], CATWALK["x1"], CATWALK["y0"], CATWALK["y1"], CATWALK["z"] - 0.1, CATWALK["z"])
for x in CATWALK["columns"]: cyl(x, CATWALK["y1"] - 0.05, 0.08, CATWALK["z"])
run, rise = CATWALK["x0"] - CATWALK["stair_x"], CATWALK["z"]; a = math.atan2(rise, run)
col("box", f"{math.hypot(run, rise)/2:.3f} 0.5 0.06", f"{CATWALK['stair_x'] + run/2} {(CATWALK['y0'] + CATWALK['y1'])/2} {rise/2 - 0.06:.3f}", extra=f'euler="0 {-a:.4f} 0"')
# --- switchgear along the north and west walls ---
CABINETS = [{"x0": -1.4, "x1": 2.6, "y0": 8.35, "y1": 9.0, "h": 2.2}, {"x0": 11.2, "x1": 13.6, "y0": 8.35, "y1": 9.0, "h": 2.2}]
for c in CABINETS: box(c["x0"], c["x1"], c["y0"], c["y1"], 0, c["h"]); rect_shape(c["x0"], c["x1"], c["y0"], c["y1"], "Switchgear")

# --- leaks: three of these six are radioactive each run (seeded); all of them vent steam. `dir` is the jet axis. ---
CANDIDATES = [
    {"id": "L1", "x": 7.2, "y": 3.9, "z": 1.0, "dir": [-0.75, -0.55, 0.08], "label": "Steam generator A hot-leg flange"},
    {"id": "L2", "x": 10.4, "y": -4.1, "z": 0.9, "dir": [0.55, -0.75, 0.12], "label": "Coolant pump B seal"},
    {"id": "L3", "x": 16.0, "y": 2.8, "z": 1.0, "dir": [-0.15, 0.6, 0.75], "label": "Pressurizer relief line"},
    {"id": "L4", "x": 14.35, "y": -6.3, "z": 1.2, "dir": [0.85, 0.4, -0.05], "label": "Steam valve V-17"},
    {"id": "L5", "x": 4.4, "y": 6.9, "z": 1.4, "dir": [-0.8, -0.5, -0.12], "label": "Feedwater header"},
    {"id": "L6", "x": 18.4, "y": 5.4, "z": 1.0, "dir": [-0.75, 0.45, 0.1], "label": "Turbine drain"},
]
WET = []
for c in CANDIDATES:
    n = math.sqrt(sum(v * v for v in c["dir"])); c["dir"] = [round(v / n, 4) for v in c["dir"]]
    cyl(c["x"], c["y"], 0.1, c["z"] + 0.25)
    WET.append([round(c["x"] + 0.9 * c["dir"][0], 2), round(c["y"] + 0.9 * c["dir"][1], 2), 1.15, 0.42])
# Condensate on epoxy: a 2 mm film whose friction overrides the foot's own (priority 2 > 1).
wet_xml = "\n".join(f'    <geom name="wet{i}" class="solid" type="cylinder" size="{r} 0.001" pos="{x} {y} 0.001" priority="2" friction="{mu} 0.005 0.0001" material="water"/>' for i, (x, y, r, mu) in enumerate(WET))

# --- loose objects ---
PROPS = []
def prop(kind, i, x, y, geoms, z=0.0, yaw=0.0):
    name = f"{kind}{i}"; PROPS.append({"name": name, "kind": kind})
    bodies.append(f'    <body name="{name}" pos="{x} {y} {z + 0.003}" euler="0 0 {yaw}">\n      <freejoint/>\n' + "\n".join(f"      <geom class=\"loose\" {q}/>" for q in geoms) + "\n    </body>")
CONE = ['type="box" size="0.19 0.19 0.018" pos="0 0 0.018" mass="2.2" material="rubber"', 'type="cylinder" size="0.13 0.09" pos="0 0 0.126" mass="0.45" material="cone"',
        'type="cylinder" size="0.09 0.1" pos="0 0 0.316" mass="0.3" material="cone"', 'type="cylinder" size="0.05 0.145" pos="0 0 0.561" mass="0.25" material="cone"']
for i, (x, y) in enumerate(((2.5, 2.3), (2.5, -2.3), (3.6, 2.7), (4.0, -4.6))): prop("cone", i, x, y, CONE, yaw=0.3 * i)
for i, (x, y) in enumerate(((2.2, 6.6), (2.95, 6.95), (15.6, -8.2))): prop("drum", i, x, y, ['type="cylinder" size="0.292 0.44" pos="0 0 0.44" mass="19" material="drum"'], yaw=i)
prop("toolbox", 0, 3.3, -5.9, ['type="box" size="0.27 0.13 0.13" pos="0 0 0.13" mass="9" material="drum"'], yaw=0.5)

materials = {"floor": "0.42 0.44 0.45 1", "wall": "0.6 0.61 0.6 1", "concrete": "0.55 0.55 0.53 1", "equipment": "0.62 0.65 0.7 1", "water": "0.3 0.4 0.5 0.5",
             "rubber": "0.08 0.08 0.08 1", "cone": "0.95 0.35 0.05 1", "drum": "0.9 0.7 0.05 1"}
mat_xml = "\n".join(f'    <material name="{n}" rgba="{c}"/>' for n, c in materials.items())
nl = "\n"
(OUT / "plant.xml").write_text(f'''<mujoco model="g1 nuclear plant">
  <include file="g1_with_hands.xml"/>
  <option cone="elliptic" impratio="3"/>
  <default>
    <default class="solid"><geom group="3" contype="1" conaffinity="1" friction="0.7 0.005 0.0001"/></default>
    <default class="loose"><geom group="3" contype="1" conaffinity="1" condim="4" friction="0.6 0.01 0.0005"/></default>
  </default>
  <visual>
    <headlight diffuse="0.55 0.55 0.55" ambient="0.3 0.3 0.33" specular="0.3 0.3 0.3"/>
    <global azimuth="140" elevation="-20"/>
  </visual>
  <asset>
{mat_xml}
  </asset>
  <worldbody>
    <light pos="6 0 9" dir="0.2 0 -1" diffuse="0.5 0.48 0.45" castshadow="false"/>
    <geom name="floor" type="plane" size="30 20 0.05" pos="9 0 0" material="floor" contype="1" conaffinity="1" friction="0.8 0.005 0.0001"/>
{nl.join(g)}
{wet_xml}
{nl.join(bodies)}
  </worldbody>
</mujoco>
''')
(OUT / "plant_mission.json").write_text(json.dumps({
    "bounds": [X0, X1, Y0, Y1], "start": [0.0, 0.0], "terminal": list(TERM), "candidates": CANDIDATES, "shields": SHIELDS, "absorbers": absorbers,
    "mu_air": 0.0030, "reactor": [RX, RY, 2.4], "steam_generators": SG, "pressurizer": PZR, "pumps": PUMPS, "catwalk": CATWALK, "cabinets": CABINETS, "wet": WET, "props": PROPS,
    "jet_thrust": 32.0, "shapes": shapes, "budget_gy": 40.0, "report_radius": 2.2, "tag_radius": 3.5}))
files = sorted(str(p.relative_to(OUT)) for p in OUT.rglob("*") if p.is_file() and p.name != "manifest.json" and not p.name.startswith("LICENSE"))
(OUT / "manifest.json").write_text(json.dumps(files, indent=0))
print("wrote plant.xml:", len(g), "colliders,", len(WET), "wet patches,", len(PROPS), "loose objects")
