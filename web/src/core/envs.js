// The environment registry: one entry per playable/benchmarked robot task.

// Robot code is imported when its mission is picked, so the home page stays small.
const robot = async (controller, visuals, name) => {
  const [c, v] = await Promise.all([controller, visuals]);
  return { Controller: c[`${name}Controller`], Visuals: v[`${name}Visuals`], materials: v.MATERIALS };
};

export const ENVS = [
  {
    id: "g1", title: "Find the reactor leak", accent: "#ffb547", focus: "50% 50%",
    pitch: "Walk a humanoid through a leaking power plant. Every pipe is steaming, only three are radioactive, and your robot can only take so much.",
    name: "Unitree G1", kind: "Humanoid", task: "Nuclear plant leak",
    story: "g1",
    mission: "Reactor 3 is leaking. Walk the plant with your dosimeter, find the radioactive leaks among the steaming pipes, flag them and report back before the radiation kills your electronics.",
    dir: "g1_plant", scene: "g1_plant/plant.xml", timeLimit: 300,
    load: () => robot(import("../robots/g1/controller.js"), import("../robots/g1/visuals.js"), "G1"),
    help: "<b>W A S D</b> walk / turn &nbsp;·&nbsp; <b>Q / E</b> sidestep &nbsp;·&nbsp; <b>Shift</b> fast &nbsp;·&nbsp; <b>Z</b> precise &nbsp;·&nbsp; <b>F</b> plant a flag &nbsp;·&nbsp; <b>G</b> undo flag &nbsp;·&nbsp; <b>Enter</b> report (green pad) &nbsp;·&nbsp; <b>Space</b> jump &nbsp;·&nbsp; <b>C</b> camera &nbsp;·&nbsp; <b>M</b> map",
    camera: { pos: [-2.4, 2.1, 1.7], target: [3.5, 0.9, -0.2] },
    camModes: "fpv",
  },
  {
    id: "franka", title: "Contain the virus", accent: "#ff6f61", focus: "50% 50%",
    pitch: "Two robot arms, four fragile tubes, four minutes until the room is purged. Pass each sample across the bench and seal the case.",
    name: "Bimanual Franka", kind: "Manipulation", task: "Biohazard containment",
    story: "franka",
    mission: "A virus sample has leaked in a BSL-4 lab. Relay four sample tubes from the rack (left arm only) through the airlock to the biohazard case (right arm only), then seal it before the purge.",
    dir: "franka_lab", scene: "franka_lab/biolab.xml", timeLimit: 240, countdown: true,
    load: () => robot(import("../robots/franka/controller.js"), import("../robots/franka/visuals.js"), "Franka"),
    help: "<b>Tab</b> switch arm &nbsp;·&nbsp; <b>W A S D</b> move gripper &nbsp;·&nbsp; <b>R / F</b> up / down &nbsp;·&nbsp; <b>Q / E</b> rotate wrist &nbsp;·&nbsp; <b>Space</b> open / close gripper &nbsp;·&nbsp; <b>C</b> camera view",
    camera: { pos: [0, 1.5, 2.0], target: [0, 0.5, -0.1] },
    camModes: [{ pos: [0, 1.5, 2.0], target: [0, 0.5, -0.1] }, { pos: [0, 2.0, 0.3], target: [0, 0.4, -0.14] }, { pos: [1.6, 1.0, 0.9], target: [0, 0.5, -0.1] }],
  },
  {
    id: "rover", title: "Search Mars for life", accent: "#ff9a5c", focus: "50% 50%",
    pitch: "Drive a rover over dunes and boulders to a possible fossil. Drill it, then get home before the battery dies.",
    name: "Husky on Mars", kind: "Rover", task: "Sample return", story: "rover",
    mission: "Scientists may have found life on Mars. Reach the survey beacon, collect the sample, and bring it back to the lander using only the rover's own SLAM map, before the battery dies.",
    dir: "rover_mars", scene: "rover_mars/mars.xml", timeLimit: 420,
    load: () => robot(import("../robots/husky/controller.js"), import("../robots/husky/visuals.js"), "Mars"),
    help: "<b>W S</b> drive &nbsp;·&nbsp; <b>A D</b> steer &nbsp;·&nbsp; <b>Space</b> brake &nbsp;·&nbsp; <b>Hold E</b> at the sample site to collect &nbsp;·&nbsp; <b>C</b> camera &nbsp;·&nbsp; <b>M</b> enlarge map &nbsp;·&nbsp; <b>T</b> true path",
    camera: { pos: [-18, 6, 18], target: [-20, 1, 24] },
    camModes: "chase",
  },
];
export const envById = (id) => ENVS.find((e) => e.id === id);
