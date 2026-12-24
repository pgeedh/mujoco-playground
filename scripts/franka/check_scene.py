"""Plain-MuJoCo sanity check of the lab: everything rests, the simulation is fast, and drops measure the impact sensor."""
import time, mujoco, numpy as np
m = mujoco.MjModel.from_xml_path("web/assets/scenes/franka_lab/biolab.xml"); d = mujoco.MjData(m); mujoco.mj_resetDataKeyframe(m, d, 0)
t = time.time()
for _ in range(3000): mujoco.mj_step(m, d)
print("x realtime", round(6 / (time.time() - t), 1), "| drift", abs(d.qpos - m.key_qpos[0]).max().round(4), "| max qvel", abs(d.qvel).max().round(4), m.joint(m.dof_jntid[abs(d.qvel).argmax()]).name)
a = m.joint("tube0_joint").qposadr[0]
for where, xy, z0 in (("bench", (-0.2, 0.05), 0.4), ("foam case", (0.6, 0.16), 0.4), ("floor", (0.0, 0.8), 0.0)):
    for h in (0.03, 0.1, 0.2, 0.4, 0.8):
        mujoco.mj_resetDataKeyframe(m, d, 0); d.qpos[a:a+3] = [*xy, z0 + 0.02 + h]; pk = 0
        for _ in range(500): mujoco.mj_step(m, d); pk = max(pk, d.sensor("tube0_impact").data[0])
        print(f"drop on {where:9s} {h:.2f} m: peak {pk:6.1f} N")
