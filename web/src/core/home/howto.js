// What to do and which keys to use, per mission. Used by the loading screen and by the in-game tutorial.
//   goal: the mission in order | keys: [key caps, what they do] | coach: practice steps (`tap` is the tablet wording), done after holding / pressing one of `codes`
export const HOWTO = {
  g1: {
    goal: ["Walk through the plant and watch the dose rate. It climbs as you get close to a radioactive leak.", "Stand near a leak and plant a flag. Three of the six steaming pipes are radioactive.", "Go back to the green pad at the control terminal and file your report."],
    keys: [["W S", "Walk forward, back"], ["A D", "Turn"], ["Q E", "Sidestep"], ["Shift", "Walk faster"], ["F", "Plant a flag"], ["G", "Take the last flag back"], ["Enter", "Report at the green pad"], ["M", "Bigger map"]],
    coach: [{ cap: "W", codes: ["KeyW"], hold: 1.2, text: "Hold W to walk forward.", tap: "Hold Forward to walk." }, { cap: "A D", codes: ["KeyA", "KeyD"], hold: 0.8, text: "Hold A or D to turn.", tap: "Hold Left or Right to turn." }, { cap: "F", codes: ["KeyF"], text: "Press F to plant a flag. Do this next to a leak.", tap: "Tap Flag to plant one. Do this next to a leak." }, { cap: "G", codes: ["KeyG"], text: "Press G to take that practice flag back.", tap: "Tap Undo flag to take it back." }],
    go: "Follow the rising dose rate at the bottom left. Leaks are usually behind something.",
  },
  franka: {
    goal: ["Use the left arm to pick a tube from the rack and set it on the tray in the middle.", "Switch to the right arm, pick the tube up and drop it into the red case.", "When all four tubes are in, press the red button with a closed gripper to seal the case."],
    keys: [["W A S D", "Move the gripper"], ["R F", "Up, down"], ["Q E", "Rotate the wrist"], ["Space", "Open or close the gripper"], ["Tab", "Switch arm"], ["C", "Change the view"]],
    coach: [{ cap: "W A S D", codes: ["KeyW", "KeyA", "KeyS", "KeyD"], hold: 1, text: "Move the gripper with W, A, S and D.", tap: "Move the gripper with the pad on the left." }, { cap: "R F", codes: ["KeyR", "KeyF"], hold: 0.8, text: "Hold F to go down, R to go up.", tap: "Hold Down or Up to change height." }, { cap: "Space", codes: ["Space"], text: "Press Space to close or open the gripper.", tap: "Tap Grip to close or open the gripper." }, { cap: "Tab", codes: ["Tab"], text: "Press Tab to switch to the other arm.", tap: "Tap Switch arm to use the other one." }],
    go: "Start with the left arm at the rack. Lower tubes gently, they break if they fall.",
  },
  rover: {
    goal: ["Drive to the blue beacon to finish the survey.", "Drive to the green beacon, stop, and hold E (or Drill) to take the sample.", "Return to the yellow beacon at the lander before the battery runs out."],
    keys: [["W S", "Drive forward, back"], ["A D", "Steer"], ["Space", "Brake"], ["E", "Hold to drill the sample"], ["C", "Free camera"], ["M", "Bigger map"]],
    coach: [{ cap: "W", codes: ["KeyW", "ArrowUp"], hold: 1.2, text: "Hold W to drive forward.", tap: "Hold Forward to drive." }, { cap: "A D", codes: ["KeyA", "KeyD", "ArrowLeft", "ArrowRight"], hold: 0.8, text: "Hold A or D to steer. It works best while moving.", tap: "Hold Left or Right to steer. It works best while moving." }, { cap: "Space", codes: ["Space"], text: "Press Space to brake.", tap: "Tap Brake to stop." }, { cap: "M", codes: ["KeyM"], text: "Press M to make the map bigger or smaller.", tap: "Tap Map to make it bigger or smaller." }],
    go: "Head for the blue beacon. Go around the smooth dunes, the wheels sink in there.",
  },
};
export const caps = (s) => s.split(" ").map((k) => `<kbd>${k}</kbd>`).join("");
export const KBD = `kbd{display:inline-block;min-width:26px;box-sizing:border-box;padding:3px 8px;margin-right:4px;border-radius:6px;background:#2a2f34;border:1px solid #4a5057;border-bottom-width:3px;color:#f5f3ef;font:600 13px/1.3 "Avenir Next",Avenir,"Segoe UI",system-ui,sans-serif;text-align:center}`;
