# MuJoCo Playground: can you operate a robot?

**One story, three robots, real physics in your browser.** A rover finds something on Mars. Two arms have to contain it. A humanoid
has to deal with what that broke. Every run is scored and seeded, so it is also a small navigation, manipulation and locomotion benchmark.

**[▶ Play it](https://mujoco-playground-alpha.vercel.app)** · [Run it locally](#run-it-locally) · [Deploy it](#deploy-on-vercel) · [Code tour](#code-tour)

![The three chapters](docs/hero.webp)

[MuJoCo](https://mujoco.org) runs as WebAssembly for the physics and [three.js](https://threejs.org) draws it. There is no server.

| Chapter | Robot | Mission | Controls |
|---|---|---|---|
| 1. Search Mars for life | **Clearpath Husky** | Survey, drill a sample, get home before the battery dies | `W S` drive, `A D` steer, `Space` brake, hold `E` drill, `M` map |
| 2. Contain the virus | **Two Franka Panda arms** | Relay four fragile tubes into a case and seal it in four minutes | `Tab` switch arm, `W A S D R F` move, `Q E` wrist, `Space` gripper |
| 3. Find the reactor leak | **Unitree G1** humanoid | Find and flag three radioactive leaks, then report | `W A S D` walk, `Q E` sidestep, `Shift` fast, `F` flag, `G` undo, `Enter` report |

Every chapter is open from the start. The first run of each one has a short hands-on tutorial with the clock stopped. `Esc` home, `B` story,
`H` tutorial, `C` camera. URL options: `?seed=N`, `?quality=high|medium|low`, `?skipstory=1`, `?embed=1`, `?debug`.

---

## What is simulated

### 1. Husky on Mars

![Husky on Mars](docs/mars.webp)

- **Soil.** Bekker pressure and sinkage with Janosi-Hanamoto shear for each wheel, slip-sinkage and ruts, over dune sand, crust and bedrock.
  Measured slip on flat / 10° / 18°: dune 4 / 10 / 97 % (stuck), crust 1 / 6 / 10 %, bedrock 0 / 5 / 9 %. Soil strength is from Viking Lander
  data; the stiffness values are representative, not measured.
- **World.** Mars gravity, one float32 heightfield shared by collision, rendering and the game, 84 convex basalt boulders (26 loose), gusts,
  dust devils, solar charging, heater load and motor current limits.
- **SLAM.** The rover navigates by its own map: simulated lidar, visual odometry and gyro, matched against an occupancy grid. RMS error was 0.3 to
  1.3 m in tests while wheel odometry drifted 7 to 32 m. It has no loop closure.
- **Score.** 30 per phase, up to 10 for speed, minus 2 per boulder hit and 5 per rollover.

### 2. Biohazard lab, two Franka arms

![The biohazard lab](docs/lab.webp)

- **Grasping.** Elliptic friction cones and real contact, about 15 N per finger. Arms use gravity compensation, published Panda joint friction and
  datasheet velocity limits, driven by damped-least-squares inverse kinematics.
- **Tubes.** The liquid is a sloshing mass, and the drawn surface follows it. Tubes burst when they land above 3 m/s or are rammed.
- **Case.** The red button drives a hinged lid that latches. It refuses with fewer than four tubes and reopens if something blocks it.
- **Score.** 17 per tube, 22 for sealing, up to 10 for speed, minus 10 per spill.

### 3. Nuclear plant, Unitree G1

![The reactor hall](docs/plant.webp)

- **Walking.** The pretrained [unitree_rl_gym](https://github.com/unitreerobotics/unitree_rl_gym) policy, run in plain JavaScript in step with the
  physics, with a command, balance and arm-swing layer around it. Compared with driving the policy directly:

  | | Before | Now |
  |---|---|---|
  | Velocity error, straight / turning | 0.22 / 0.31 | 0.07 / 0.11 |
  | Heading drift over 5 s | 11.6° | 0.8° |
  | Standing drift per minute | 1.97 m | 0.003 m |
  | Falls over 16 scripted missions | 11 | 7 |

- **Plant.** Equipment is solid, cones and drums move, steam jets push the robot and puddles are slippery.
- **Radiation.** Inverse square with air and concrete attenuation along the path, buildup, and counting noise on the gauge (not on the dose).
- **Score.** 22 per leak, 9 for the report, up to 10 for speed and 15 for dose left, minus 3 per fall.

### Scripted runs

| Mission | Result |
|---|---|
| Mars, 6 seeds | all completed, 97 to 98 (one 86 with five boulder hits) |
| Lab, seeds 0 to 3 | all completed, 96, no spills |
| Plant, 16 seeds | all completed, 93.7 on average |

---

## Run it locally

```bash
git clone https://github.com/pgeedh/mujoco-playground && cd mujoco-playground/web
npm install
npm run dev        # http://localhost:8080, no build step
npm run check      # lint, spelling and production build into web/dist
```

## Deploy on Vercel

Import the repository and deploy. `vercel.json` has the build settings (framework "Other", output `web/dist`) and cache rules. For page views,
switch on **Analytics** for the project in the Vercel dashboard.

The build bundles the code, packs each scene into one compressed file and gives everything in `build/` a content hash so browsers can keep it.
The home page script is about 30 KB; a mission downloads 2 to 14 MB when it is picked.

To embed it: `<iframe src="https://YOUR-APP.vercel.app/?embed=1" width="100%" height="560" style="border:0" allow="fullscreen"></iframe>`

## Use World Labs worlds as backdrops

Drop a world exported from [World Labs](https://www.worldlabs.ai) (Marble) or any glTF into `web/assets/worlds/<env id>/`
(`g1`, `franka` or `rover`) with a `world.json`:

```json
{ "file": "scene.glb", "position": [0, 0, 0], "rotation": [0, 0, 0], "scale": 1, "hide": ["tree1"] }
```

It is shown as the visual backdrop (three.js coordinates, y up); `hide` lists MuJoCo body names whose stand-in visuals should be hidden.
Physics still comes from the MuJoCo scene, so add collision geometry for anything you want to touch.

---

## Code tour

```
web/
├─ index.html, vercel.json, scripts/build.mjs
├─ assets/        home/ story/ (films)  textures/  policy/  scenes/ (MuJoCo models)
└─ src/
   ├─ main.js               picks the phone preview or the game
   ├─ play.js               home page, loading and the story flow (small, loads first)
   ├─ game.js               renderer, cameras, physics loop
   ├─ mujocoUtils.js        MuJoCo to three.js conversion
   ├─ core/                 envs.js (mission registry), bench.js (clock, score, export), briefing.js, sceneLoader.js
   │  ├─ home/              loader, how-to texts, tutorial, films, chapters, end card, analytics
   │  └─ render/            HDR pipeline, materials, particles, normals, base class for a mission's look
   └─ robots/{g1,franka,husky}/   controller.js, visuals.js, story.js and the mission's own physics
scripts/
├─ dev/           serve.py, play.mjs (drive the game headless), flow.mjs (visitor test), film.mjs + encode_films.py
└─ g1/ franka/ husky/       scene builders, headless mission tests, controller benchmark
```

A controller implements `bindModel`, `load`, `reset(data, seed)`, `beforeStep(data, dt)`, `update(data)` and the benchmark methods (`hasInput`,
`isSuccess`, `getMetrics`, `score`, optionally `isFailed` / `isFinished`). To add a mission, build a scene XML, run
`python scripts/make_manifests.py`, add a folder in `robots/` and an entry in `core/envs.js`, `core/home/howto.js` and `core/home/chapters.js`.

Headless tests, faster than real time:

```bash
node scripts/g1/sim.mjs mission 0
node scripts/husky/test_mission.mjs mission 0
```

## The first version

The original game, with its GIFs, renders and README, is kept in [`docs/v1`](docs/v1/README.md).

| Before | Now |
|---|---|
| ![Mars in the first version](docs/v1/renders/husky_wide.jpg) | ![Mars now](docs/mars.webp) |
| ![The lab in the first version](docs/v1/renders/franka_overview.jpg) | ![The lab now](docs/lab.webp) |
| ![The plant in the first version](docs/v1/renders/g1_survey.jpg) | ![The plant now](docs/plant.webp) |

## Honest notes

- The walking policy is an existing one, not trained here. Jumps are scripted, and after a fall a limited outside force helps the robot up.
- Sloshing liquid is a moving mass, not a fluid solver. Visible steam and dust are effects; the forces on the robots are computed separately.
- Lidar, visual odometry and gyro are simulated sensors on top of the true physics state.
- Phones only show a preview page. Tablets get on-screen buttons; laptops and desktops use the keyboard. Gamepad support for the G1 exists but has not been tested on hardware.
- The story, leak strengths and dose limits are fiction. The robot models and the Mars ground photograph are real.

## Credits and licenses

- **Textures, models and HDRI**: [Poly Haven](https://polyhaven.com) (CC0), listed per mission in `web/assets/textures/*/CREDITS.md`.
- **Ground photo**: NASA/JPL-Caltech/MSSS, *Gravel-Covered Martian Surface* (PIA16018), Mars Descent Imager on Curiosity. NASA media are free to use with credit.
- **Unitree G1** and **Franka Panda** MJCF and meshes: [MuJoCo Menagerie](https://github.com/google-deepmind/mujoco_menagerie) (BSD-3 and Apache-2.0, see `LICENSE` files in `web/assets/scenes`).
- **Clearpath Husky** meshes: [husky/husky](https://github.com/husky/husky) (BSD-3, `web/assets/scenes/rover_mars/LICENSE_husky`).
- **Walking policy**: [unitree_rl_gym](https://github.com/unitreerobotics/unitree_rl_gym) (BSD-3).
- **Task design** for stacking-style checks follows [robosuite](https://github.com/ARISE-Initiative/robosuite); scene conversion is trimmed from [zalo/mujoco_wasm](https://github.com/zalo/mujoco_wasm).
- [MuJoCo](https://mujoco.org), [three.js](https://threejs.org), [onnxruntime-web](https://onnxruntime.ai) (used only to check the walking policy).
